import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { authenticate, parseApiKeys } from "@/lib/auth";
import { RateLimiter } from "@/lib/ratelimit";
import { securityHeaders } from "@/next.config";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

describe("hashed API keys", () => {
  const prev = process.env.SHOWUP_API_KEYS;
  afterEach(() => {
    process.env.SHOWUP_API_KEYS = prev;
  });

  it("accepts sha256:<hex>:community entries without knowing the raw key", () => {
    const key = "k_galle_0123456789abcdef0123";
    process.env.SHOWUP_API_KEYS = `sha256:${sha(key)}:gdg-galle,k_raw_dev_key_0123456789:gdg-dev`;
    expect(authenticate(`Bearer ${key}`)).toMatchObject({ community: "gdg-galle" });
    expect(authenticate("Bearer k_raw_dev_key_0123456789")).toMatchObject({ community: "gdg-dev" });
    expect(authenticate(`Bearer ${sha(key)}`)).toBeNull();
    expect(authenticate(`Basic ${key}`)).toBeNull();
  });

  it("gives a stable key id that is not the key", () => {
    const [e] = parseApiKeys("k_raw_dev_key_0123456789:gdg-dev");
    expect(e.keyId).toMatch(/^[0-9a-f]{12}$/);
    expect(e.keyId).toBe(sha("k_raw_dev_key_0123456789").slice(0, 12));
  });

  it("never puts the key in config errors", () => {
    expect(() => parseApiKeys("tiny-secret:gdg-dev")).toThrow(expect.objectContaining({ message: expect.not.stringContaining("tiny-secret") }));
  });
});

describe("RateLimiter", () => {
  it("allows up to the limit then asks the caller to wait", () => {
    const rl = new RateLimiter();
    const t = 1_000_000;
    expect(rl.take("k", 1, 2, 60_000, t)).toBe(0);
    expect(rl.take("k", 1, 2, 60_000, t)).toBe(0);
    expect(rl.take("k", 1, 2, 60_000, t + 1_000)).toBe(59);
    expect(rl.take("other", 1, 2, 60_000, t)).toBe(0);
    expect(rl.take("k", 1, 2, 60_000, t + 60_000)).toBe(0);
  });

  it("charges batch rows by size", () => {
    const rl = new RateLimiter();
    expect(rl.take("k", 900, 1000, 3_600_000, 0)).toBe(0);
    expect(rl.take("k", 200, 1000, 3_600_000, 0)).toBeGreaterThan(0);
    expect(rl.take("k", 100, 1000, 3_600_000, 0)).toBe(0);
  });
});

describe("route rate limits", () => {
  it("returns 429 with Retry-After once a key is over its limit", async () => {
    vi.resetModules();
    vi.stubEnv("SHOWUP_RATE_REQUESTS_PER_MIN", "3");
    try {
      const { POST } = await import("@/app/api/v1/score/route");
      const req = () => new Request("http://test", {
        method: "POST",
        headers: { authorization: "Bearer k_test_kandy_0123456789", "content-type": "application/json" },
        body: JSON.stringify({ email: "rate.limit@example.org" }),
      });
      const statuses = [];
      for (let i = 0; i < 4; i++) statuses.push((await POST(req())).status);
      expect(statuses).toEqual([200, 200, 200, 429]);
      const res = await POST(req());
      expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("security headers", () => {
  const get = (k: string) => securityHeaders.find((h) => h.key === k)?.value ?? "";
  it("locks down framing, sniffing and sources", () => {
    expect(get("X-Frame-Options")).toBe("DENY");
    expect(get("X-Content-Type-Options")).toBe("nosniff");
    expect(get("Strict-Transport-Security")).toContain("max-age=");
    const csp = get("Content-Security-Policy");
    for (const d of ["default-src 'self'", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'"]) expect(csp).toContain(d);
  });
});
