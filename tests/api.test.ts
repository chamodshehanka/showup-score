import { describe, expect, it, vi } from "vitest";
import { POST as score } from "@/app/api/v1/score/route";
import { POST as scoreBatch } from "@/app/api/v1/score/batch/route";
import { POST as attendance } from "@/app/api/v1/attendance/route";
import { POST as attendanceBatch } from "@/app/api/v1/attendance/batch/route";
import { POST as forget } from "@/app/api/v1/forget/route";
import { POST as exportPerson } from "@/app/api/v1/export/route";
import { POST as retention } from "@/app/api/internal/retention/route";
import { cutoffDate } from "@/lib/retention";
import { getStore } from "@/lib/store";
import { parseApiKeys } from "@/lib/auth";

// Route tests against the memory store. Identifiers are synthetic and never printed.

const COLOMBO = "k_test_colombo_0123456789";
const KANDY = "k_test_kandy_0123456789";

type Handler = (req: Request) => Promise<Response>;

async function call(h: Handler, body: unknown, key: string | null = COLOMBO) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (key) headers.authorization = `Bearer ${key}`;
  const res = await h(new Request("http://test/api", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
}

// unique per run so tests do not depend on order
const uid = Math.random().toString(36).slice(2, 8);
const email = (n: string) => `api.${uid}.${n}@example.org`;

describe("auth", () => {
  it("401s without a key or with an unknown one", async () => {
    expect((await call(score, { email: email("x") }, null)).status).toBe(401);
    expect((await call(score, { email: email("x") }, "k_wrong_key_0123456789")).status).toBe(401);
  });
  it("401s before looking at the body", async () => {
    expect((await call(score, "{not json", null)).status).toBe(401);
  });
  it("rejects short keys and bad community ids in config", () => {
    expect(() => parseApiKeys("short:gdg-colombo")).toThrow();
    expect(() => parseApiKeys("k_long_enough_0123456789:Bad Name")).toThrow();
    expect(() => parseApiKeys("")).toThrow();
    expect(parseApiKeys("k_long_enough_0123456789:gdg-galle")[0].community).toBe("gdg-galle");
  });
});

describe("validation", () => {
  it("400s on malformed JSON", async () => {
    expect(await call(score, "{not json")).toEqual({ status: 400, body: { error: "invalid_json" } });
  });
  it("400s on unknown fields without echoing values", async () => {
    const r = await call(score, { email: email("x"), secret_field: "do-not-echo" });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("invalid_request");
    expect(JSON.stringify(r.body)).not.toContain("do-not-echo");
  });
  it("400s on a bad outcome or date", async () => {
    const base = { email: email("x"), event_id: "e1", event_date: "2026-01-10", outcome: "attended" };
    expect((await call(attendance, { ...base, outcome: "maybe" })).status).toBe(400);
    expect((await call(attendance, { ...base, event_date: "2026-02-30" })).status).toBe(400);
    expect((await call(attendance, { ...base, event_date: "10/01/2026" })).status).toBe(400);
    expect((await call(attendance, { ...base, event_id: "has space" })).status).toBe(400);
  });
  it("400s on batches over 1000", async () => {
    const applicants = Array.from({ length: 1001 }, (_, i) => ({ ref: String(i), email: email(String(i)) }));
    expect((await call(scoreBatch, { applicants })).status).toBe(400);
  });
  it("422s when no identifier is usable, naming only the kinds", async () => {
    const r = await call(score, { phone: "not-a-phone", nic: "nope" });
    expect(r.status).toBe(422);
    expect(r.body).toMatchObject({ error: "no_valid_identifier", invalid_identifiers: ["phone", "nic"] });
    expect(JSON.stringify(r.body)).not.toContain("not-a-phone");
    expect((await call(score, {})).status).toBe(422);
  });
});

describe("flow", () => {
  it("scores a newcomer as new", async () => {
    const r = await call(score, { email: email("new") });
    expect(r).toEqual({ status: 200, body: expect.objectContaining({ matched: false, score: 0.5, tier: "new", confidence: "low", summary: "no attendance history yet" }) });
  });

  it("records attendance, overwrites by event_id, and scores", async () => {
    const who = { email: email("a"), phone: "0779990001" };
    expect((await call(attendance, { ...who, event_id: "e1", event_date: "2026-11-01", outcome: "no_show" })).body).toMatchObject({ recorded: true, created: true });
    await call(attendance, { ...who, event_id: "e1", event_date: "2026-11-01", outcome: "attended" });
    await call(attendance, { phone: "077 999 0001", event_id: "e2", event_date: "2026-11-15", outcome: "attended" });
    const r = await call(score, { phone: "+94779990001" });
    expect(r.body).toMatchObject({ matched: true, selected: 2, attended: 2, no_shows: 0, summary: "attended 2 of 2" });
  });

  it("reports partially invalid identifiers but still scores", async () => {
    const r = await call(score, { email: email("a"), nic: "bad" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ matched: true, invalid_identifiers: ["nic"] });
  });

  it("merges people linked by a new registration", async () => {
    const nic = "199001200345";
    await call(attendance, { email: email("m1"), event_id: "e1", event_date: "2026-10-01", outcome: "no_show" });
    await call(attendance, { nic, event_id: "e2", event_date: "2026-10-02", outcome: "no_show" });
    const r = await call(attendance, { email: email("m1"), nic, event_id: "e3", event_date: "2026-10-03", outcome: "attended" });
    expect(r.body).toMatchObject({ recorded: true, created: false, merged: 1 });
    expect((await call(score, { nic })).body).toMatchObject({ selected: 3, attended: 1, tier: "risky" });
  });

  it("batch scores with refs, inline row errors and counts", async () => {
    const r = await call(scoreBatch, {
      applicants: [
        { ref: "row-2", email: email("a") },
        { ref: "row-3", email: email("nobody") },
        { ref: "row-4", phone: "junk" },
      ],
    });
    expect(r.status).toBe(200);
    expect(r.body.results[0]).toMatchObject({ ref: "row-2", matched: true, attended: 2, selected: 2 });
    expect(r.body.results[1]).toMatchObject({ ref: "row-3", matched: false, tier: "new" });
    expect(r.body.results[2]).toEqual({ ref: "row-4", error: "no_valid_identifier", invalid_identifiers: ["phone"] });
    expect(r.body.counts).toEqual({ [r.body.results[0].tier]: 1, new: 1, error: 1 });
    expect(JSON.stringify(r.body)).not.toContain("example.org");
  });

  it("batch records attendance with per-row results", async () => {
    const r = await call(attendanceBatch, {
      records: [
        { ref: "r1", email: email("b1"), event_id: "imp", event_date: "2026-09-01", outcome: "attended" },
        { ref: "r2", phone: "bad", event_id: "imp", event_date: "2026-09-01", outcome: "no_show" },
      ],
    });
    expect(r.body.counts).toEqual({ recorded: 1, failed: 1 });
    expect(r.body.results[1]).toMatchObject({ index: 1, ref: "r2", error: "no_valid_identifier" });
  });

  it("keeps communities isolated", async () => {
    expect((await call(score, { email: email("a") }, KANDY)).body).toMatchObject({ matched: false, tier: "new" });
    expect((await call(forget, { email: email("a") }, KANDY)).body).toEqual({ deleted: false });
    expect((await call(score, { email: email("a") }, COLOMBO)).body.matched).toBe(true);
  });

  it("forgets a person and all linked identifiers", async () => {
    expect((await call(forget, { email: email("a") })).body).toEqual({ deleted: true });
    expect((await call(score, { phone: "0779990001" })).body).toMatchObject({ matched: false, tier: "new" });
  });
});

describe("retention", () => {
  const CRON = "cron-secret-for-tests-0123456789abcdef";
  const run = (key: string | null) => {
    const headers: Record<string, string> = {};
    if (key) headers.authorization = `Bearer ${key}`;
    return retention(new Request("http://test/api/internal/retention", { method: "POST", headers }));
  };

  it("refuses to store events older than the retention period", async () => {
    const r = await call(attendance, { email: email("r1"), event_id: "ancient", event_date: "2001-01-01", outcome: "no_show" });
    expect(r.status).toBe(422);
    expect(r.body).toMatchObject({ error: "outside_retention", kept_from: cutoffDate() });
    const b = await call(attendanceBatch, { records: [{ email: email("r1"), event_id: "ancient", event_date: "2001-01-01", outcome: "no_show" }] });
    expect(b.body.results[0]).toMatchObject({ error: "outside_retention" });
  });

  it("ignores expired events when scoring and deletes them when the job runs", async () => {
    const c = "gdg-colombo";
    const { identify } = await import("@/lib/identity");
    const hashes = identify({ email: email("r2") }).hashes;
    const store = await getStore();
    await store.recordOutcome(c, hashes, { eventId: "old", eventDate: "2001-01-01", outcome: "no_show" });
    await store.recordOutcome(c, hashes, { eventId: "recent", eventDate: "2026-11-01", outcome: "attended" });
    expect((await call(score, { email: email("r2") })).body).toMatchObject({ selected: 1, attended: 1 });

    vi.stubEnv("SHOWUP_CRON_SECRET", CRON);
    try {
      expect((await run(null)).status).toBe(401);
      expect((await run(COLOMBO)).status).toBe(401);
      const res = await run(CRON);
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ cutoff: cutoffDate(), deleted_events: expect.any(Number) });
    } finally {
      vi.unstubAllEnvs();
    }
    const exp = await call(exportPerson, { email: email("r2") });
    expect(exp.body.events.map((e: { event_id: string }) => e.event_id)).toEqual(["recent"]);
  });

  it("is disabled when no cron secret is configured", async () => {
    expect((await run("")).status).toBe(401);
    expect((await run("anything-at-all-0123456789abcdef0123")).status).toBe(401);
  });
});

describe("export", () => {
  it("returns a person's events and score without identifiers", async () => {
    const who = { email: email("x1"), phone: "0778880001" };
    await call(attendance, { ...who, event_id: "ex-2", event_date: "2026-10-02", outcome: "no_show" });
    await call(attendance, { ...who, event_id: "ex-1", event_date: "2026-10-01", outcome: "attended" });
    const r = await call(exportPerson, { phone: "0778880001" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      matched: true,
      events: [
        { event_id: "ex-1", event_date: "2026-10-01", outcome: "attended" },
        { event_id: "ex-2", event_date: "2026-10-02", outcome: "no_show" },
      ],
      score: expect.objectContaining({ selected: 2, attended: 1 }),
      retention: { kept_from: cutoffDate() },
    });
    expect(JSON.stringify(r.body)).not.toContain("example.org");
    expect(JSON.stringify(r.body)).not.toContain("0778880001");
  });

  it("is scoped to the caller's community", async () => {
    expect((await call(exportPerson, { email: email("x1") }, KANDY)).body).toMatchObject({ matched: false, events: [] });
  });

  it("needs auth and a usable identifier", async () => {
    expect((await call(exportPerson, { email: email("x1") }, null)).status).toBe(401);
    expect((await call(exportPerson, { phone: "junk" })).status).toBe(422);
  });
});
