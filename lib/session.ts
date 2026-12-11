import { createHash } from "node:crypto";
import { getAuth } from "firebase-admin/auth";
import { communitiesFor } from "@/lib/admins";
import { adminApp } from "@/lib/firebase";

// Dashboard sessions. The browser signs in with Google through Firebase Auth
// and posts the ID token once; the server checks it, checks SHOWUP_ADMINS, and
// swaps it for a Firebase session cookie (httpOnly, verified on every request,
// revocable). The cookie is named __session because Firebase's CDN forwards
// only that cookie to the app.

export const SESSION_COOKIE = "__session";
export const SESSION_MAX_AGE_S = 8 * 3600;
/** Only recently signed-in tokens may start a session. */
const MAX_AUTH_AGE_S = 5 * 60;

export interface Admin {
  uid: string;
  email: string;
  communities: string[];
  /** short, non-reversible id for audit lines and request logs */
  actor: string;
}

const actorOf = (uid: string) => createHash("sha256").update(`admin:${uid}`).digest("hex").slice(0, 12);

function adminFrom(claims: { uid: string; email?: string; email_verified?: boolean }): Admin | null {
  if (!claims.email || claims.email_verified !== true) return null;
  const communities = communitiesFor(claims.email);
  if (communities.length === 0) return null;
  return { uid: claims.uid, email: claims.email, communities, actor: actorOf(claims.uid) };
}

export type StartResult = { ok: true; cookie: string; admin: Admin } | { ok: false; reason: "invalid_token" | "stale_token" | "not_an_organizer" };

export async function startSession(idToken: string, nowS = Math.floor(Date.now() / 1000)): Promise<StartResult> {
  const auth = getAuth(adminApp());
  let claims;
  try {
    claims = await auth.verifyIdToken(idToken, true);
  } catch {
    return { ok: false, reason: "invalid_token" };
  }
  if (nowS - claims.auth_time > MAX_AUTH_AGE_S) return { ok: false, reason: "stale_token" };
  const admin = adminFrom(claims);
  if (!admin) return { ok: false, reason: "not_an_organizer" };
  const cookie = await auth.createSessionCookie(idToken, { expiresIn: SESSION_MAX_AGE_S * 1000 });
  return { ok: true, cookie, admin };
}

/** The signed-in organizer for a session cookie, or null. Checks revocation and SHOWUP_ADMINS every time. */
export async function adminFromSession(cookie: string | undefined): Promise<Admin | null> {
  if (!cookie) return null;
  try {
    const claims = await getAuth(adminApp()).verifySessionCookie(cookie, true);
    return adminFrom(claims);
  } catch {
    return null;
  }
}

export async function endSession(cookie: string | undefined): Promise<void> {
  if (!cookie) return;
  try {
    const claims = await getAuth(adminApp()).verifySessionCookie(cookie);
    await getAuth(adminApp()).revokeRefreshTokens(claims.sub);
  } catch {
    // already invalid
  }
}
