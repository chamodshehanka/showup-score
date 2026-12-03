import { describe, expect, it } from "vitest";
import { computeScore, confidenceFor, demoScore, weight, type HistoryEntry, type Outcome } from "./score";

const NOW = new Date("2026-12-01T00:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000);
const h = (outcome: Outcome, age = 0): HistoryEntry => ({ outcome, eventDate: daysAgo(age) });

describe("weight", () => {
  it("halves every half-life", () => {
    expect(weight(0)).toBe(1);
    expect(weight(365)).toBeCloseTo(0.5, 10);
    expect(weight(730)).toBeCloseTo(0.25, 10);
  });
  it("treats future dates as today", () => {
    expect(weight(-30)).toBe(1);
  });
});

describe("computeScore", () => {
  it("gives newcomers a neutral 0.5 and the new tier", () => {
    const r = computeScore([], NOW);
    expect(r).toMatchObject({ score: 0.5, tier: "new", confidence: "low", selected: 0, summary: "no attendance history yet" });
  });

  it("applies the formula without decay", () => {
    // (2 + 1) / (5 + 2)
    const r = computeScore([h("attended"), h("attended"), h("no_show"), h("no_show"), h("no_show")], NOW);
    expect(r.score).toBe(0.429);
    expect(r).toMatchObject({ tier: "risky", confidence: "high", selected: 5, attended: 2, no_shows: 3, summary: "attended 2 of 5" });
  });

  it("weights older events less", () => {
    // attended 1 year ago (w=0.5), no-show today (w=1): (0.5+1)/(1.5+2)
    expect(computeScore([h("attended", 365), h("no_show", 0)], NOW).score).toBe(0.429);
    // no-show 1 year ago, attended today: (1+1)/(1.5+2)
    expect(computeScore([h("no_show", 365), h("attended", 0)], NOW).score).toBe(0.571);
  });

  it("never counts a released seat as a selection", () => {
    const base = computeScore([h("attended"), h("no_show")], NOW);
    const withRelease = computeScore([h("attended"), h("no_show"), h("released_seat"), h("released_seat")], NOW);
    expect(withRelease.score).toBe(base.score);
    expect(withRelease.selected).toBe(2);
    expect(withRelease.released).toBe(2);
    expect(withRelease.summary).toBe("attended 1 of 2, released seat 2x");
  });

  it("keeps someone with only released seats as new", () => {
    const r = computeScore([h("released_seat")], NOW);
    expect(r).toMatchObject({ score: 0.5, tier: "new", summary: "no attendance history yet (released seat 1x)" });
  });

  it("does not mark anyone risky before two selections", () => {
    const r = computeScore([h("no_show")], NOW);
    expect(r.score).toBe(0.333);
    expect(r.tier).toBe("ok");
    expect(computeScore([h("no_show"), h("no_show")], NOW).tier).toBe("risky");
  });

  it("uses tier boundaries 0.75 and 0.5", () => {
    // (2+1)/(2+2) = 0.75
    expect(computeScore([h("attended"), h("attended")], NOW)).toMatchObject({ score: 0.75, tier: "reliable" });
    // (1+1)/(2+2) = 0.5
    expect(computeScore([h("attended"), h("no_show")], NOW)).toMatchObject({ score: 0.5, tier: "ok" });
  });

  it("respects a custom half-life", () => {
    expect(computeScore([h("attended", 30), h("no_show", 30)], NOW, 30).score).toBe(0.5);
    expect(computeScore([h("attended", 30), h("no_show", 0)], NOW, 30).score).toBe(0.429);
  });

  it("rounds to three decimals", () => {
    const r = computeScore([h("attended", 100), h("no_show", 10), h("attended", 400)], NOW);
    expect(Number.isInteger(r.score * 1000)).toBe(true);
  });
});

describe("confidenceFor", () => {
  it.each([
    [0, "low"], [1, "low"], [2, "medium"], [4, "medium"], [5, "high"], [40, "high"],
  ] as const)("%i selections -> %s", (n, c) => {
    expect(confidenceFor(n)).toBe(c);
  });
});

describe("demoScore", () => {
  it("matches the website's default slider position", () => {
    // 2 attended, 1 ghosted, 1 released, 6 months ago
    const r = demoScore(2, 1, 1, 6);
    expect(r.score.toFixed(2)).toBe("0.59");
    expect(r).toMatchObject({ tier: "ok", summary: "attended 2 of 3, released seat 1x" });
  });
});
