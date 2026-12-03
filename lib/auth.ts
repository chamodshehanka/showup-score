import { createHash, timingSafeEqual } from "node:crypto";
import { COMMUNITY_RE } from "@/lib/store/types";

// API keys come from SHOWUP_API_KEYS, a comma-separated list of either
//   sha256:<64 hex>:community   (recommended: only the digest is stored)
//   <raw key>:community         (fine for local development)
// Generate a key and its hashed entry with `npm run keygen -- <community>`.
// Each key maps to exactly one community. Digests are compared in constant time.

const MIN_KEY_LENGTH = 16;

export interface KeyEntry { digest: Buffer; community: string; keyId: string }
export interface Principal { community: string; keyId: string }

let cache: { raw: string; entries: KeyEntry[] } | null = null;

export const digestKey = (key: string) => createHash("sha256").update(key).digest();
/** Short, non-secret identifier for logs and rate limits. */
const keyIdOf = (digest: Buffer) => digest.toString("hex").slice(0, 12);

export function parseApiKeys(raw: string | undefined): KeyEntry[] {
  if (!raw || !raw.trim()) throw new Error("SHOWUP_API_KEYS is not set");
  return raw.split(",").map((pair) => pair.trim()).filter(Boolean).map((pair) => {
    const i = pair.lastIndexOf(":");
    const key = pair.slice(0, i).trim();
    const community = pair.slice(i + 1).trim();
    // never include the key itself in error messages
    if (i <= 0 || !COMMUNITY_RE.test(community)) {
      throw new Error("SHOWUP_API_KEYS has an invalid entry (expected key:community, community [a-z0-9-])");
    }
    let digest: Buffer;
    const hashed = /^sha256:([0-9a-f]{64})$/i.exec(key);
    if (hashed) {
      digest = Buffer.from(hashed[1], "hex");
    } else {
      if (key.length < MIN_KEY_LENGTH) throw new Error(`SHOWUP_API_KEYS has a key shorter than ${MIN_KEY_LENGTH} characters`);
      digest = digestKey(key);
    }
    return { digest, community, keyId: keyIdOf(digest) };
  });
}

function entries(): KeyEntry[] {
  const raw = process.env.SHOWUP_API_KEYS ?? "";
  if (!cache || cache.raw !== raw) cache = { raw, entries: parseApiKeys(raw) };
  return cache.entries;
}

/** Returns who is calling for a valid "Authorization: Bearer <key>" header, else null. */
export function authenticate(header: string | null): Principal | null {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header ?? "");
  if (!m) return null;
  const d = digestKey(m[1]);
  let found: Principal | null = null;
  for (const e of entries()) {
    // check every entry so timing does not depend on position
    if (timingSafeEqual(d, e.digest)) found = { community: e.community, keyId: e.keyId };
  }
  return found;
}
