import { cookies } from "next/headers";
import { audit } from "@/lib/audit";
import { json, readJson, HttpError } from "@/lib/http";
import { SESSION_COOKIE, SESSION_MAX_AGE_S, endSession, startSession } from "@/lib/session";

// Dashboard sign-in and sign-out. Only same-origin browser requests may set
// the cookie; the cookie itself is httpOnly and SameSite=Strict.

function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(req: Request): Promise<Response> {
  const started = Date.now();
  const done = (res: Response, actor?: string) => {
    audit({ route: "session/start", status: res.status, keyId: actor ? `admin:${actor}` : undefined, ms: Date.now() - started });
    return res;
  };
  if (!sameOrigin(req)) return done(json({ error: "forbidden" }, 403));
  let idToken: unknown;
  try {
    idToken = ((await readJson(req)) as { idToken?: unknown })?.idToken;
  } catch (err) {
    if (err instanceof HttpError) return done(json(err.body, err.status));
    throw err;
  }
  if (typeof idToken !== "string" || idToken.length > 8192) return done(json({ error: "invalid_request" }, 400));
  try {
    const r = await startSession(idToken);
    if (!r.ok) return done(json({ error: r.reason }, r.reason === "not_an_organizer" ? 403 : 401));
    (await cookies()).set(SESSION_COOKIE, r.cookie, {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: "/",
      maxAge: SESSION_MAX_AGE_S,
    });
    return done(json({ communities: r.admin.communities }), r.admin.actor);
  } catch (err) {
    console.error(`[session/start] ${(err as Error)?.name ?? "Error"}`);
    return done(json({ error: "internal_error" }, 500));
  }
}

export async function DELETE(req: Request): Promise<Response> {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const jar = await cookies();
  await endSession(jar.get(SESSION_COOKIE)?.value);
  jar.delete(SESSION_COOKIE);
  audit({ route: "session/end", status: 200, ms: 0 });
  return json({ ok: true });
}
