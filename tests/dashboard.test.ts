import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { communitiesFor, parseAdmins } from "@/lib/admins";
import { exportFor, forgetFor, importRows, logRequest, requestsFor, scoreRows, setRequestStatus, summaryFor } from "@/lib/dashboard";
import type { Admin } from "@/lib/session";
import { MemoryStore } from "@/lib/store/memory";
import { addWorkingDays, todayInColombo } from "@/lib/workdays";

// Organizer identities and attendee identifiers here are synthetic.

const auth = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  verifySessionCookie: vi.fn(),
  createSessionCookie: vi.fn(async () => "session-cookie-value"),
  revokeRefreshTokens: vi.fn(),
}));
vi.mock("firebase-admin/auth", () => ({ getAuth: () => auth }));

describe("SHOWUP_ADMINS", () => {
  it("maps lowercased emails to one or more communities", () => {
    const m = parseAdmins("Lead@Example.org:gdg-colombo, lead@example.org:gdg-kandy,other@example.org:gdg-galle");
    expect(m.get("lead@example.org")).toEqual(["gdg-colombo", "gdg-kandy"]);
    expect(m.get("other@example.org")).toEqual(["gdg-galle"]);
  });
  it("rejects bad entries without echoing them", () => {
    expect(() => parseAdmins("lead@example.org:Bad Name")).toThrow(expect.objectContaining({ message: expect.not.stringContaining("lead@") }));
    expect(() => parseAdmins("no-at-sign:gdg-colombo")).toThrow();
  });
  it("is empty when unset", () => {
    expect(parseAdmins(undefined).size).toBe(0);
  });
});

describe("working days", () => {
  it("skips weekends", () => {
    expect(addWorkingDays("2026-12-04", 1)).toBe("2026-12-07"); // Friday to Monday
    expect(addWorkingDays("2026-12-01", 21)).toBe("2026-12-30");
  });
  it("uses the date in Colombo", () => {
    expect(todayInColombo(new Date("2026-12-08T19:00:00Z"))).toBe("2026-12-09");
  });
});

describe("sessions", () => {
  beforeEach(() => {
    vi.stubEnv("SHOWUP_ADMINS", "lead@example.org:gdg-colombo");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });
  const now = 2_000_000_000;

  it("starts a session for a verified organizer with a fresh token", async () => {
    const { startSession } = await import("@/lib/session");
    auth.verifyIdToken.mockResolvedValueOnce({ uid: "u1", email: "Lead@example.org", email_verified: true, auth_time: now - 10 });
    const r = await startSession("token", now);
    expect(r).toMatchObject({ ok: true, cookie: "session-cookie-value", admin: { communities: ["gdg-colombo"], actor: expect.stringMatching(/^[0-9a-f]{12}$/) } });
    expect(auth.verifyIdToken).toHaveBeenCalledWith("token", true);
  });

  it("refuses unknown, unverified, stale and invalid tokens", async () => {
    const { startSession } = await import("@/lib/session");
    auth.verifyIdToken.mockResolvedValueOnce({ uid: "u2", email: "someone@example.org", email_verified: true, auth_time: now });
    expect(await startSession("t", now)).toEqual({ ok: false, reason: "not_an_organizer" });
    auth.verifyIdToken.mockResolvedValueOnce({ uid: "u1", email: "lead@example.org", email_verified: false, auth_time: now });
    expect(await startSession("t", now)).toEqual({ ok: false, reason: "not_an_organizer" });
    auth.verifyIdToken.mockResolvedValueOnce({ uid: "u1", email: "lead@example.org", email_verified: true, auth_time: now - 3600 });
    expect(await startSession("t", now)).toEqual({ ok: false, reason: "stale_token" });
    auth.verifyIdToken.mockRejectedValueOnce(new Error("bad"));
    expect(await startSession("t", now)).toEqual({ ok: false, reason: "invalid_token" });
    expect(auth.createSessionCookie).not.toHaveBeenCalled();
  });

  it("re-checks SHOWUP_ADMINS on every request", async () => {
    const { adminFromSession } = await import("@/lib/session");
    auth.verifySessionCookie.mockResolvedValue({ uid: "u1", email: "lead@example.org", email_verified: true });
    expect((await adminFromSession("c"))?.communities).toEqual(["gdg-colombo"]);
    vi.stubEnv("SHOWUP_ADMINS", "other@example.org:gdg-colombo");
    expect(communitiesFor("lead@example.org")).toEqual([]);
    expect(await adminFromSession("c")).toBeNull();
    expect(await adminFromSession(undefined)).toBeNull();
    auth.verifySessionCookie.mockRejectedValueOnce(new Error("revoked"));
    expect(await adminFromSession("c")).toBeNull();
  });
});

describe("dashboard operations", () => {
  const admin: Admin = { uid: "u1", email: "lead@example.org", communities: ["gdg-colombo"], actor: "abc123abc123" };
  const store = new MemoryStore();
  const c = "gdg-colombo";

  it("refuses communities the organizer does not run", async () => {
    expect(await summaryFor(store, admin, "gdg-kandy")).toEqual({ ok: false, error: "forbidden", message: undefined });
    expect((await scoreRows(store, admin, "gdg-kandy", { applicants: [{ email: "x@example.org" }] })).ok).toBe(false);
  });

  it("imports, summarises, scores, exports and forgets", async () => {
    const records = [
      { ref: "row-2", email: "dash.a@example.org", event_id: "d1", event_date: "2026-10-01", outcome: "attended" },
      { ref: "row-3", email: "dash.b@example.org", event_id: "d1", event_date: "2026-10-01", outcome: "no_show" },
    ];
    const imp = await importRows(store, admin, c, { records });
    expect(imp).toMatchObject({ ok: true, data: { counts: { recorded: 2, failed: 0 } } });
    expect(await summaryFor(store, admin, c)).toMatchObject({ ok: true, data: { people: 2, events: [{ eventId: "d1", attended: 1, no_show: 1 }] } });

    const sc = await scoreRows(store, admin, c, { applicants: [{ ref: "row-2", email: "dash.a@example.org" }] });
    expect(sc).toMatchObject({ ok: true, data: { results: [{ ref: "row-2", matched: true, attended: 1 }] } });

    expect(await exportFor(store, admin, c, { email: "dash.a@example.org" })).toMatchObject({ ok: true, data: { events: [{ event_id: "d1" }] } });
    expect(await forgetFor(store, admin, c, { email: "dash.a@example.org" })).toEqual({ ok: true, data: { deleted: true } });
    expect(await exportFor(store, admin, c, { phone: "junk" })).toMatchObject({ ok: false, error: "no_valid_identifier" });
  });

  it("rejects malformed input with the API's schemas", async () => {
    expect((await importRows(store, admin, c, { records: [{ email: "x@example.org", event_id: "bad id", event_date: "2026-10-01", outcome: "attended" }] })).ok).toBe(false);
    expect((await scoreRows(store, admin, c, { applicants: [], extra: 1 })).ok).toBe(false);
  });

  it("logs requests with a 21-working-day due date and closes them", async () => {
    const r = await logRequest(store, admin, c, { kind: "deletion", receivedOn: "2026-12-01", note: "thread 7" });
    expect(r).toMatchObject({ ok: true, data: { status: "open", dueOn: "2026-12-30", createdBy: admin.actor } });
    if (!r.ok) throw new Error();
    const closed = await setRequestStatus(store, admin, c, r.data.id, "done", new Date("2026-12-05T04:00:00Z"));
    expect(closed).toMatchObject({ ok: true, data: { status: "done", closedOn: "2026-12-05" } });
    expect(await setRequestStatus(store, admin, c, "missing-id", "done")).toMatchObject({ ok: false, error: "not_found" });
    expect(await setRequestStatus(store, admin, c, "../x", "done")).toMatchObject({ ok: false, error: "invalid_request" });
    expect(await logRequest(store, admin, c, { kind: "other", receivedOn: "2026-12-01", note: "" })).toMatchObject({ ok: false });
    const list = await requestsFor(store, admin, c);
    expect(list.ok && list.data.length).toBe(1);
  });
});
