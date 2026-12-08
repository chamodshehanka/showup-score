import { createHmac } from "node:crypto";
import { normalizeEmail, normalizeNic, normalizePhone } from "@/lib/normalize";

// Identity matching. Raw identifiers are normalised and hashed here and never
// leave this module. Only HMAC-SHA256(secret, kind + ":" + value) is stored.

export { normalizeEmail, normalizeNic, normalizePhone };

export type IdentifierKind = "email" | "phone" | "nic";

export interface RawIdentifiers {
  email?: string | null;
  phone?: string | null;
  nic?: string | null;
}

export interface Identity {
  /** Hex HMAC hashes for every identifier that parsed. */
  hashes: string[];
  /** Kinds that were supplied but could not be parsed. Never the values. */
  invalid: IdentifierKind[];
}

const MIN_SECRET_LENGTH = 16;

function hashSecret(): string {
  const secret = process.env.SHOWUP_HASH_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`SHOWUP_HASH_SECRET must be set and at least ${MIN_SECRET_LENGTH} characters`);
  }
  return secret;
}

export function hashIdentifier(kind: IdentifierKind, normalized: string): string {
  return createHmac("sha256", hashSecret()).update(`${kind}:${normalized}`).digest("hex");
}

const NORMALIZERS: Record<IdentifierKind, (v: string) => string | null> = {
  email: normalizeEmail,
  phone: normalizePhone,
  nic: normalizeNic,
};

/** Normalise and hash whatever identifiers were supplied. Empty strings count as absent. */
export function identify(raw: RawIdentifiers): Identity {
  const hashes: string[] = [];
  const invalid: IdentifierKind[] = [];
  for (const kind of ["email", "phone", "nic"] as const) {
    const value = raw[kind];
    if (value == null || value.trim() === "") continue;
    const normalized = NORMALIZERS[kind](value);
    if (normalized === null) invalid.push(kind);
    else hashes.push(hashIdentifier(kind, normalized));
  }
  return { hashes, invalid };
}
