import type { z } from "zod";
import { audit } from "@/lib/audit";
import { authenticate, type Principal } from "@/lib/auth";
import { limitRequest, limitRows } from "@/lib/ratelimit";
import { ExpiredEventError, NoIdentifierError } from "@/lib/service";
import { getStore, type Store } from "@/lib/store";

// Shared plumbing for the JSON routes. Request bodies are never logged; errors
// log only the route and the error class.

export const MAX_BODY_BYTES = 1_000_000;

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const unauthorized = () =>
  Response.json({ error: "unauthorized" }, { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="showup"', "Cache-Control": "no-store" } });

export const tooMany = (retryAfter: number) =>
  Response.json({ error: "rate_limited", retry_after: retryAfter }, { status: 429, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" } });

/** Authenticate and apply the per-request rate limit. Returns a Response to send on failure. */
export function guard(req: Request): Principal | Response {
  const who = authenticate(req.headers.get("authorization"));
  if (!who) return unauthorized();
  const wait = limitRequest(who.keyId);
  return wait ? tooMany(wait) : who;
}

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

/**
 * Wrap a POST handler: auth (401), rate limits (429), JSON + schema (400),
 * no identifier (422). Every call writes one audit line without personal data.
 */
export function handler<S extends z.ZodType>(
  route: string,
  schema: S,
  fn: (ctx: Ctx<z.infer<S>>) => Promise<unknown>,
  rows: (body: z.infer<S>) => number = () => 1,
) {
  return async (req: Request): Promise<Response> => {
    const started = Date.now();
    let who: Principal | undefined;
    let count: number | undefined;
    const done = (res: Response) => {
      audit({ route, status: res.status, keyId: who?.keyId, community: who?.community, rows: count, ms: Date.now() - started });
      return res;
    };
    try {
      const g = guard(req);
      if (g instanceof Response) return done(g);
      who = g;
      const parsed = schema.safeParse(await readJson(req));
      if (!parsed.success) return done(json({ error: "invalid_request", issues: issues(parsed.error) }, 400));
      count = rows(parsed.data);
      const wait = limitRows(who.keyId, count);
      if (wait) return done(tooMany(wait));
      const store = await getStore();
      return done(json(await fn({ community: who.community, store, body: parsed.data })));
    } catch (err) {
      if (err instanceof HttpError) return done(json(err.body, err.status));
      if (err instanceof NoIdentifierError) {
        return done(json({ error: "no_valid_identifier", message: "Send at least one valid email, phone or nic.", invalid_identifiers: err.invalid }, 422));
      }
      if (err instanceof ExpiredEventError) {
        return done(json({ error: "outside_retention", message: "event_date is older than the retention period.", kept_from: err.keptFrom }, 422));
      }
      console.error(`[${route}] ${(err as Error)?.name ?? "Error"}`);
      return done(json({ error: "internal_error" }, 500));
    }
  };
}
