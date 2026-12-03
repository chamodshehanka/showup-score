import { describe, expect, it } from "vitest";
import { hashIdentifier, identify, normalizeEmail, normalizeNic, normalizePhone } from "./identity";

// All identifiers below are synthetic. Nothing here is printed.

describe("normalizeEmail", () => {
  it("lowercases and trims", () => {
    expect(normalizeEmail("  Someone@Example.ORG ")).toBe("someone@example.org");
  });
  it("folds Gmail dots and +tags", () => {
    expect(normalizeEmail("Test.User+devfest@gmail.com")).toBe("testuser@gmail.com");
  });
  it("maps googlemail.com to gmail.com", () => {
    expect(normalizeEmail("test.user@googlemail.com")).toBe("testuser@gmail.com");
  });
  it("keeps dots and +tags on other domains", () => {
    expect(normalizeEmail("test.user+x@example.org")).toBe("test.user+x@example.org");
  });
  it("rejects malformed addresses", () => {
    for (const bad of ["", "nobody", "@example.org", "a@", "a@@b.org", "a b@example.org", "a@localhost", "+tag@gmail.com"]) {
      expect(normalizeEmail(bad)).toBeNull();
    }
  });
});

describe("normalizePhone", () => {
  it.each([
    ["0771234567", "+94771234567"],
    ["077 123 4567", "+94771234567"],
    ["077-123-4567", "+94771234567"],
    ["771234567", "+94771234567"],
    ["94771234567", "+94771234567"],
    ["+94 77 123 4567", "+94771234567"],
    ["0094771234567", "+94771234567"],
    ["+44 20 7946 0000", "+442079460000"],
    ["(+1) 415-555-0100", "+14155550100"],
  ])("normalises a local or international format to E.164 (case %#)", (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });
  it("rejects junk", () => {
    for (const bad of ["", "12345", "phone", "+0123456789", "07712345678901234", "+94"]) {
      expect(normalizePhone(bad)).toBeNull();
    }
  });
});

describe("normalizeNic", () => {
  it("converts the old format to the new one", () => {
    expect(normalizeNic("853400937V")).toBe("198534000937");
    expect(normalizeNic("853400937v")).toBe("198534000937");
    expect(normalizeNic("853400937X")).toBe("198534000937");
  });
  it("handles women's day offsets (500+)", () => {
    expect(normalizeNic("907651234V")).toBe("199076501234");
  });
  it("keeps the new format", () => {
    expect(normalizeNic("198534000937")).toBe("198534000937");
    expect(normalizeNic(" 1985 3400 0937 ")).toBe("198534000937");
  });
  it("old and new forms of the same NIC hash the same", () => {
    expect(identify({ nic: "853400937V" }).hashes).toEqual(identify({ nic: "198534000937" }).hashes);
  });
  it("rejects invalid NICs", () => {
    for (const bad of ["", "853400937", "85340093V", "853400937A", "854000937V", "850000937V", "19850000093", "199940000937"]) {
      expect(normalizeNic(bad)).toBeNull();
    }
  });
});

describe("hashing", () => {
  it("is deterministic hex HMAC-SHA256", () => {
    const a = hashIdentifier("email", "x@example.org");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(hashIdentifier("email", "x@example.org")).toBe(a);
  });
  it("separates kinds", () => {
    expect(hashIdentifier("email", "123")).not.toBe(hashIdentifier("phone", "123"));
  });
  it("depends on the secret", () => {
    const a = hashIdentifier("email", "x@example.org");
    const prev = process.env.SHOWUP_HASH_SECRET;
    process.env.SHOWUP_HASH_SECRET = "another-secret-0123456789abcdef";
    try {
      expect(hashIdentifier("email", "x@example.org")).not.toBe(a);
    } finally {
      process.env.SHOWUP_HASH_SECRET = prev;
    }
  });
  it("refuses a missing or short secret", () => {
    const prev = process.env.SHOWUP_HASH_SECRET;
    process.env.SHOWUP_HASH_SECRET = "short";
    try {
      expect(() => hashIdentifier("email", "x@example.org")).toThrow(/SHOWUP_HASH_SECRET/);
    } finally {
      process.env.SHOWUP_HASH_SECRET = prev;
    }
  });
});

describe("identify", () => {
  it("hashes every valid identifier and lists invalid kinds only", () => {
    const r = identify({ email: "a.b@gmail.com", phone: "nope", nic: "853400937V" });
    expect(r.hashes).toHaveLength(2);
    expect(r.invalid).toEqual(["phone"]);
    expect(JSON.stringify(r)).not.toContain("gmail");
  });
  it("treats empty strings as absent", () => {
    expect(identify({ email: " ", phone: "" })).toEqual({ hashes: [], invalid: [] });
  });
  it("matches Gmail aliases to the same hash", () => {
    expect(identify({ email: "Te.St+x@googlemail.com" }).hashes).toEqual(identify({ email: "test@gmail.com" }).hashes);
  });
});
