// The ShowUp Score. Pure functions, no I/O, shared by the API, the MCP server
// and the website sliders so the three can never disagree.

export type Outcome = "attended" | "no_show" | "released_seat";
export const OUTCOMES: readonly Outcome[] = ["attended", "no_show", "released_seat"];

export type Tier = "new" | "reliable" | "ok" | "risky";
export type Confidence = "low" | "medium" | "high";

export interface HistoryEntry {
  outcome: Outcome;
  eventDate: Date;
}

export interface ScoreResult {
  score: number;
  tier: Tier;
  confidence: Confidence;
  selected: number;
  attended: number;
  no_shows: number;
  released: number;
  summary: string;
}

export const DEFAULT_HALF_LIFE_DAYS = 365;
export const RELIABLE_AT = 0.75;
export const OK_AT = 0.5;
/** Nobody is marked risky with fewer selections than this. */
export const MIN_SELECTIONS_FOR_RISKY = 2;

const DAY_MS = 86_400_000;

export function weight(ageDays: number, halfLifeDays = DEFAULT_HALF_LIFE_DAYS): number {
  return Math.pow(0.5, Math.max(0, ageDays) / halfLifeDays);
}

export function tierFor(score: number, selected: number): Tier {
  if (selected === 0) return "new";
  if (score >= RELIABLE_AT) return "reliable";
  if (score >= OK_AT || selected < MIN_SELECTIONS_FOR_RISKY) return "ok";
  return "risky";
}

export function confidenceFor(selected: number): Confidence {
  if (selected < 2) return "low";
  if (selected < 5) return "medium";
  return "high";
}

export function summarize(attended: number, selected: number, released: number): string {
  if (selected === 0) {
    return released > 0 ? `no attendance history yet (released seat ${released}x)` : "no attendance history yet";
  }
  const base = `attended ${attended} of ${selected}`;
  return released > 0 ? `${base}, released seat ${released}x` : base;
}

/**
 * w = 0.5 ^ (age_days / half_life)
 * score = (sum attended*w + 1) / (sum selected*w + 2)
 * A released seat is counted but never treated as a selection.
 */
export function computeScore(
  history: readonly HistoryEntry[],
  now: Date = new Date(),
  halfLifeDays: number = DEFAULT_HALF_LIFE_DAYS,
): ScoreResult {
  let attended = 0;
  let noShows = 0;
  let released = 0;
  let attendedW = 0;
  let selectedW = 0;
  for (const h of history) {
    if (h.outcome === "released_seat") {
      released++;
      continue;
    }
    const w = weight((now.getTime() - h.eventDate.getTime()) / DAY_MS, halfLifeDays);
    selectedW += w;
    if (h.outcome === "attended") {
      attended++;
      attendedW += w;
    } else {
      noShows++;
    }
  }
  const selected = attended + noShows;
  const score = Math.round(((attendedW + 1) / (selectedW + 2)) * 1000) / 1000;
  return {
    score,
    tier: tierFor(score, selected),
    confidence: confidenceFor(selected),
    selected,
    attended,
    no_shows: noShows,
    released,
    summary: summarize(attended, selected, released),
  };
}

/** Average days per month, used by the website sliders. */
export const DAYS_PER_MONTH = 30.44;

/** Website demo: every event happened `months` ago. Runs the real formula. */
export function demoScore(attended: number, noShows: number, released: number, months: number, halfLifeDays = DEFAULT_HALF_LIFE_DAYS): ScoreResult {
  const now = new Date(Date.UTC(2026, 0, 1));
  const eventDate = new Date(now.getTime() - months * DAYS_PER_MONTH * DAY_MS);
  const history: HistoryEntry[] = [
    ...Array.from({ length: attended }, () => ({ outcome: "attended" as const, eventDate })),
    ...Array.from({ length: noShows }, () => ({ outcome: "no_show" as const, eventDate })),
    ...Array.from({ length: released }, () => ({ outcome: "released_seat" as const, eventDate })),
  ];
  return computeScore(history, now, halfLifeDays);
}
