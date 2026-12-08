import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { identify } from "@/lib/identity";
import { MemoryStore } from "./memory";
import { dropBefore, mergeEvents, type Store } from "./types";

// Shared behaviour suite. Runs on the memory store always, and on Firestore
// when FIRESTORE_EMULATOR_HOST is set (npm run test:emulator).
// Identifiers are synthetic and only their hashes reach the store.

const A_EMAIL = identify({ email: "person.a@gmail.com" }).hashes;
const A_PHONE = identify({ phone: "0770000001" }).hashes;
const A_NIC = identify({ nic: "900010001V" }).hashes;
const B_EMAIL = identify({ email: "person.b@example.org" }).hashes;

const ev = (eventId: string, outcome: "attended" | "no_show" | "released_seat" = "attended", eventDate = "2026-01-10") => ({ eventId, eventDate, outcome });

function suite(name: string, make: () => Promise<Store>) {
  describe(name, () => {
    // unique community per test so runs against a shared emulator never collide
    const community = () => `t-${randomUUID().slice(0, 8)}`;

    it("returns no match for unknown people", async () => {
      const s = await make();
      expect(await s.lookup(community(), A_EMAIL)).toEqual({ matched: false, events: {} });
    });

    it("records and finds a person by any one identifier", async () => {
      const s = await make();
      const c = community();
      const r = await s.recordOutcome(c, [...A_EMAIL, ...A_PHONE], ev("e1"));
      expect(r).toEqual({ created: true, merged: 0 });
      for (const h of [A_EMAIL, A_PHONE]) {
        const found = await s.lookup(c, h);
        expect(found.matched).toBe(true);
        expect(Object.keys(found.events)).toEqual(["e1"]);
      }
      expect((await s.lookup(c, A_NIC)).matched).toBe(false);
    });

    it("overwrites when the same event_id is sent again", async () => {
      const s = await make();
      const c = community();
      await s.recordOutcome(c, A_EMAIL, ev("e1", "no_show"));
      const r = await s.recordOutcome(c, A_EMAIL, ev("e1", "attended"));
      expect(r).toEqual({ created: false, merged: 0 });
      const { events } = await s.lookup(c, A_EMAIL);
      expect(Object.keys(events)).toHaveLength(1);
      expect(events.e1.outcome).toBe("attended");
    });

    it("merges two people when a new record links them", async () => {
      const s = await make();
      const c = community();
      await s.recordOutcome(c, A_EMAIL, ev("e1", "attended"));
      await s.recordOutcome(c, A_NIC, ev("e2", "no_show"));
      // read-only lookup across both combines events without merging
      expect(Object.keys((await s.lookup(c, [...A_EMAIL, ...A_NIC])).events).sort()).toEqual(["e1", "e2"]);

      const r = await s.recordOutcome(c, [...A_EMAIL, ...A_PHONE, ...A_NIC], ev("e3", "attended"));
      expect(r).toEqual({ created: false, merged: 1 });
      for (const h of [A_EMAIL, A_PHONE, A_NIC]) {
        expect(Object.keys((await s.lookup(c, h)).events).sort()).toEqual(["e1", "e2", "e3"]);
      }
    });

    it("keeps the newest outcome when merged people share an event", async () => {
      const s = await make();
      const c = community();
      await s.recordOutcome(c, A_EMAIL, ev("e1", "no_show"));
      await s.recordOutcome(c, A_NIC, ev("e1", "released_seat"));
      await s.recordOutcome(c, [...A_EMAIL, ...A_NIC], ev("e2"));
      const { events } = await s.lookup(c, A_EMAIL);
      expect(events.e1.outcome).toBe("released_seat");
    });

    it("forgets a person and every linked identifier", async () => {
      const s = await make();
      const c = community();
      await s.recordOutcome(c, [...A_EMAIL, ...A_PHONE, ...A_NIC], ev("e1"));
      await s.recordOutcome(c, B_EMAIL, ev("e1"));
      expect(await s.forget(c, A_PHONE)).toEqual({ deleted: true });
      for (const h of [A_EMAIL, A_PHONE, A_NIC]) expect((await s.lookup(c, h)).matched).toBe(false);
      expect((await s.lookup(c, B_EMAIL)).matched).toBe(true);
      expect(await s.forget(c, A_PHONE)).toEqual({ deleted: false });
      // a forgotten identifier starts fresh
      expect((await s.recordOutcome(c, A_EMAIL, ev("e9"))).created).toBe(true);
    });

    it("keeps communities isolated", async () => {
      const s = await make();
      const c1 = community();
      const c2 = community();
      await s.recordOutcome(c1, A_EMAIL, ev("e1"));
      expect((await s.lookup(c2, A_EMAIL)).matched).toBe(false);
      expect(await s.forget(c2, A_EMAIL)).toEqual({ deleted: false });
      expect((await s.lookup(c1, A_EMAIL)).matched).toBe(true);
    });

    it("looks up many hash sets in order", async () => {
      const s = await make();
      const c = community();
      await s.recordOutcome(c, A_EMAIL, ev("e1"));
      await s.recordOutcome(c, B_EMAIL, ev("e1", "no_show"));
      const rs = await s.lookupMany(c, [B_EMAIL, A_NIC, A_EMAIL, []]);
      expect(rs.map((r) => r.matched)).toEqual([true, false, true, false]);
      expect(rs[0].events.e1.outcome).toBe("no_show");
    });

    it("does not split a person under concurrent writes", async () => {
      const s = await make();
      const c = community();
      await Promise.all([
        s.recordOutcome(c, A_EMAIL, ev("e1")),
        s.recordOutcome(c, [...A_EMAIL, ...A_NIC], ev("e2")),
        s.recordOutcome(c, [...A_NIC, ...A_PHONE], ev("e3")),
      ]);
      for (const h of [A_EMAIL, A_PHONE, A_NIC]) {
        expect(Object.keys((await s.lookup(c, h)).events).sort()).toEqual(["e1", "e2", "e3"]);
      }
    });

    it("purges expired events and people left with none", async () => {
      const s = await make();
      const c = community();
      // dates far in the past so a shared emulator holds nothing else this old
      await s.recordOutcome(c, [...A_EMAIL, ...A_PHONE], ev("old1", "no_show", "1990-01-01"));
      await s.recordOutcome(c, B_EMAIL, ev("old2", "attended", "1990-02-01"));
      await s.recordOutcome(c, B_EMAIL, ev("new1", "attended", "2026-01-01"));
      const r = await s.purgeBefore("1990-06-01");
      expect(r.events).toBeGreaterThanOrEqual(2);
      expect(r.people).toBeGreaterThanOrEqual(1);
      for (const h of [A_EMAIL, A_PHONE]) expect((await s.lookup(c, h)).matched).toBe(false);
      expect(Object.keys((await s.lookup(c, B_EMAIL)).events)).toEqual(["new1"]);
      // a purged identifier starts fresh
      expect((await s.recordOutcome(c, A_PHONE, ev("e9"))).created).toBe(true);
    });

    it("rejects malformed community ids", async () => {
      const s = await make();
      await expect(s.lookup("../other", A_EMAIL)).rejects.toThrow(/community/);
    });
  });
}

suite("MemoryStore", async () => new MemoryStore());

const emulator = !!process.env.FIRESTORE_EMULATOR_HOST;
describe.skipIf(!emulator)("Firestore emulator", () => {
  suite("FirestoreStore", async () => {
    const { FirestoreStore } = await import("./firestore");
    return new FirestoreStore();
  });
});

describe("mergeEvents", () => {
  it("prefers the newer updatedAt and keeps the target on ties", () => {
    const a = { x: { outcome: "no_show" as const, eventDate: "2026-01-01", updatedAt: 5 } };
    const b = { x: { outcome: "attended" as const, eventDate: "2026-01-01", updatedAt: 5 }, y: { outcome: "attended" as const, eventDate: "2026-01-02", updatedAt: 1 } };
    expect(mergeEvents(a, b)).toEqual({ x: a.x, y: b.y });
    expect(mergeEvents(a, { x: { ...b.x, updatedAt: 6 } }).x.outcome).toBe("attended");
  });
});

describe("dropBefore", () => {
  it("keeps events on or after the cutoff", () => {
    const e = (d: string) => ({ outcome: "attended" as const, eventDate: d, updatedAt: 1 });
    expect(dropBefore({ a: e("2020-01-01"), b: e("2023-12-09"), c: e("2024-01-01") }, "2023-12-09"))
      .toEqual({ kept: { b: e("2023-12-09"), c: e("2024-01-01") }, dropped: 1 });
  });
});
