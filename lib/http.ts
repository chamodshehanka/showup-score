import type { z } from "zod";
import { authenticate } from "@/lib/auth";
import { NoIdentifierError } from "@/lib/service";
import { getStore, type Store } from "@/lib/store";

// Shared plumbing for the JSON routes. Request bodies are never logged; errors
// log only the route and the error class.

export const MAX_BODY_BYTES = 1_000_000;

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const unauthorized = () =>
  Response.json({ error: "unauthorized" }, { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="showup"', "Cache-Control": "no-store" } });

export class HttpError extends Error {
  constructor(public status: number, public body: Record<string, unknown>) {
    super(String(body.error));
  }
}

/** zod issues reduced to path + message. zod messages never contain the input value. */
export function issues(err: z.ZodError) {
  return err.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
}

export async function readJson(req: Request): Promise<unknown> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BODY_BYTES) throw new HttpError(413, { error: "body_too_large" });
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) throw new HttpError(413, { error: "body_too_large" });
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, { error: "invalid_json" });
  }
}

export interface Ctx<T> { community: string; store: Store; body: T }

/** Wrap a POST handler: auth (401), JSON + schema (400), no identifier (422). */
export function handler<S extends z.ZodType>(route: string, schema: S, fn: (ctx: Ctx<z.infer<S>>) => Promise<unknown>) {
  return async (req: Request): Promise<Response> => {
    try {
      const community = authenticate(req.headers.get("authorization"));
      if (!community) return unauthorized();
      const parsed = schema.safeParse(await readJson(req));
      if (!parsed.success) return json({ error: "invalid_request", issues: issues(parsed.error) }, 400);
      const store = await getStore();
      return json(await fn({ community, store, body: parsed.data }));
    } catch (err) {
      if (err instanceof HttpError) return json(err.body, err.status);
      if (err instanceof NoIdentifierError) {
        return json({ error: "no_valid_identifier", message: "Send at least one valid email, phone or nic.", invalid_identifiers: err.invalid }, 422);
      }
      console.error(`[${route}] ${(err as Error)?.name ?? "Error"}`);
      return json({ error: "internal_error" }, 500);
    }
  };
}
