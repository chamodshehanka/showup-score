import { createHash, timingSafeEqual } from "node:crypto";
import { COMMUNITY_RE } from "@/lib/store/types";

// API keys come from SHOWUP_API_KEYS="key:community,key:community".
// Each key maps to exactly one community. Keys are compared as SHA-256 digests
// in constant time so response timing does not leak key prefixes.

const MIN_KEY_LENGTH = 16;

interface KeyEntry { digest: Buffer; community: string }

let cache: { raw: string; entries: KeyEntry[] } | null = null;

const digest = (s: string) => createHash("sha256").update(s).digest();

export function parseApiKeys(raw: string | undefined): KeyEntry[] {
  if (!raw || !raw.trim()) throw new Error("SHOWUP_API_KEYS is not set");
  return raw.split(",").map((pair) => pair.trim()).filter(Boolean).map((pair) => {
    const i = pair.lastIndexOf(":");
    const key = pair.slice(0, i).trim();
    const community = pair.slice(i + 1).trim();
    if (i <= 0 || key.length < MIN_KEY_LENGTH || !COMMUNITY_RE.test(community)) {
      // never include the key itself in the message
      throw new Error(`SHOWUP_API_KEYS has an invalid entry (keys need ${MIN_KEY_LENGTH}+ chars, communities [a-z0-9-])`);
    }
    return { digest: digest(key), community };
  });
}

function entries(): KeyEntry[] {
  const raw = process.env.SHOWUP_API_KEYS ?? "";
  if (!cache || cache.raw !== raw) cache = { raw, entries: parseApiKeys(raw) };
  return cache.entries;
}

/** Returns the community for a valid "Authorization: Bearer <key>" header, else null. */
export function authenticate(header: string | null): string | null {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header ?? "");
  if (!m) return null;
  const d = digest(m[1]);
  let found: string | null = null;
  for (const e of entries()) {
    // check every entry so timing does not depend on position
    if (timingSafeEqual(d, e.digest)) found = e.community;
  }
  return found;
}
