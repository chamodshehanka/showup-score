import { createHmac } from "node:crypto";

// Identity matching. Raw identifiers are normalised and hashed here and never
// leave this module. Only HMAC-SHA256(secret, kind + ":" + value) is stored.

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

const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

/** Lowercase; for Gmail also drop dots and +tags and fold googlemail.com. */
export function normalizeEmail(input: string): string | null {
  const s = input.trim().toLowerCase();
  const at = s.indexOf("@");
  if (at <= 0 || at !== s.lastIndexOf("@") || at === s.length - 1) return null;
  if (/\s/.test(s)) return null;
  let local = s.slice(0, at);
  let domain = s.slice(at + 1);
  if (!domain.includes(".") || domain.startsWith(".") || domain.endsWith(".")) return null;
  if (GMAIL_DOMAINS.has(domain)) {
    domain = "gmail.com";
    local = local.split("+")[0].replace(/\./g, "");
    if (!local) return null;
  }
  return `${local}@${domain}`;
}

/** E.164. Numbers without a country code are assumed to be Sri Lankan (+94). */
export function normalizePhone(input: string): string | null {
  let s = input.trim().replace(/[\s\-().]/g, "");
  if (s.startsWith("00")) s = "+" + s.slice(2);
  if (s.startsWith("+")) {
    // keep as is
  } else if (/^0\d{9}$/.test(s)) {
    s = "+94" + s.slice(1);
  } else if (/^\d{9}$/.test(s)) {
    s = "+94" + s;
  } else if (/^94\d{9}$/.test(s)) {
    s = "+" + s;
  } else {
    return null;
  }
  return /^\+[1-9]\d{7,14}$/.test(s) ? s : null;
}

function validNicDay(day: number): boolean {
  return (day >= 1 && day <= 366) || (day >= 501 && day <= 866);
}

/** Sri Lankan NIC in the 12-digit format. Old 853400937V becomes 198534000937. */
export function normalizeNic(input: string): string | null {
  const s = input.trim().replace(/\s/g, "").toUpperCase();
  let m = /^(\d{2})(\d{3})(\d{3})(\d)[VX]$/.exec(s);
  if (m) {
    if (!validNicDay(Number(m[2]))) return null;
    return `19${m[1]}${m[2]}0${m[3]}${m[4]}`;
  }
  m = /^(\d{4})(\d{3})(\d{5})$/.exec(s);
  if (m) {
    if (!validNicDay(Number(m[2]))) return null;
    return s;
  }
  return null;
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
