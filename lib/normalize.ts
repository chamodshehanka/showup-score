// Identifier normalisation. Pure functions with no secrets or Node APIs, so the
// import script and the dashboard can match rows locally the same way the
// server does before hashing.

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

/** Sri Lankan NIC in the 12-digit format. Old YYDDDSSSSV becomes 19YYDDD0SSSS. */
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
