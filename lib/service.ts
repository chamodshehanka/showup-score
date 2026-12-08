import { identify, type IdentifierKind } from "@/lib/identity";
import { cutoffDate } from "@/lib/retention";
import { computeScore, DEFAULT_HALF_LIFE_DAYS, type HistoryEntry, type Outcome, type ScoreResult, type Tier } from "@/lib/score";
import type { AttendanceInput, Identifiers } from "@/lib/schemas";
import type { EventMap, Store, StoredEvent } from "@/lib/store/types";

// Business logic shared by the REST routes and the MCP tools.
// Raw identifiers go straight into identify() and are never returned or logged.

export class NoIdentifierError extends Error {
  constructor(public readonly invalid: IdentifierKind[]) {
    super("no usable email, phone or nic");
    this.name = "NoIdentifierError";
  }
}

/** The event happened before the retention cutoff, so it must not be stored (PDPA s.9). */
export class ExpiredEventError extends Error {
  constructor(public readonly keptFrom: string) {
    super("event_date is older than the retention period");
    this.name = "ExpiredEventError";
  }
}

export type ScoreResponse = ScoreResult & { matched: boolean; invalid_identifiers?: IdentifierKind[] };
export type RowError = { error: "no_valid_identifier" | "internal_error"; invalid_identifiers?: IdentifierKind[] };

export function halfLifeDays(): number {
  const n = Number(process.env.SHOWUP_HALF_LIFE_DAYS);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_HALF_LIFE_DAYS;
}

/** Events inside the retention period only, so expired data never counts even before the job deletes it. */
function liveEvents(events: EventMap, now: Date): [string, StoredEvent][] {
  const cutoff = cutoffDate(now);
  return Object.entries(events).filter(([, e]) => e.eventDate >= cutoff);
}

function toHistory(events: EventMap, now: Date): HistoryEntry[] {
  return liveEvents(events, now).map(([, e]) => ({ outcome: e.outcome, eventDate: new Date(`${e.eventDate}T00:00:00Z`) }));
}

function withInvalid<T extends object>(body: T, invalid: IdentifierKind[]): T & { invalid_identifiers?: IdentifierKind[] } {
  return invalid.length ? { ...body, invalid_identifiers: invalid } : body;
}

function identifyOrThrow(ids: Identifiers) {
  const id = identify(ids);
  if (id.hashes.length === 0) throw new NoIdentifierError(id.invalid);
  return id;
}

export async function scoreOne(store: Store, community: string, ids: Identifiers, now = new Date()): Promise<ScoreResponse> {
  const id = identifyOrThrow(ids);
  const found = await store.lookup(community, id.hashes);
  return withInvalid({ matched: found.matched, ...computeScore(toHistory(found.events, now), now, halfLifeDays()) }, id.invalid);
}

export interface BatchApplicant extends Identifiers { ref?: string }
export type BatchRow = ({ ref?: string } & ScoreResponse) | ({ ref?: string } & RowError);

export async function scoreBatch(store: Store, community: string, applicants: BatchApplicant[], now = new Date()) {
  const ids = applicants.map((a) => identify(a));
  const usable = ids.map((id, i) => ({ id, i })).filter(({ id }) => id.hashes.length > 0);
  const found = await store.lookupMany(community, usable.map(({ id }) => id.hashes));
  const byIndex = new Map(usable.map(({ i }, k) => [i, found[k]]));
  const half = halfLifeDays();

  const counts: Partial<Record<Tier | "error", number>> = {};
  const results: BatchRow[] = applicants.map((a, i) => {
    const refPart = a.ref !== undefined ? { ref: a.ref } : {};
    const f = byIndex.get(i);
    if (!f) {
      counts.error = (counts.error ?? 0) + 1;
      return withInvalid({ ...refPart, error: "no_valid_identifier" as const }, ids[i].invalid);
    }
    const s = computeScore(toHistory(f.events, now), now, half);
    counts[s.tier] = (counts[s.tier] ?? 0) + 1;
    return withInvalid({ ...refPart, matched: f.matched, ...s }, ids[i].invalid);
  });
  return { results, counts };
}

export async function recordAttendance(store: Store, community: string, input: AttendanceInput, now = new Date()) {
  const keptFrom = cutoffDate(now);
  if (input.event_date < keptFrom) throw new ExpiredEventError(keptFrom);
  const id = identifyOrThrow(input);
  const r = await store.recordOutcome(community, id.hashes, {
    eventId: input.event_id,
    eventDate: input.event_date,
    outcome: input.outcome as Outcome,
  });
  return withInvalid({ recorded: true as const, created: r.created, merged: r.merged }, id.invalid);
}

const CONCURRENCY = 8;

export type AttendanceRowResult = { index: number; ref?: string; error?: string; [k: string]: unknown };

export async function recordAttendanceBatch(store: Store, community: string, records: (AttendanceInput & { ref?: string })[]) {
  const results: AttendanceRowResult[] = new Array(records.length);
  let recorded = 0;
  let failed = 0;
  let next = 0;
  async function worker() {
    while (next < records.length) {
      const i = next++;
      const rec = records[i];
      const head = rec.ref !== undefined ? { index: i, ref: rec.ref } : { index: i };
      try {
        results[i] = { ...head, ...(await recordAttendance(store, community, rec)) };
        recorded++;
      } catch (err) {
        failed++;
        if (err instanceof NoIdentifierError) {
          results[i] = withInvalid({ ...head, error: "no_valid_identifier" }, err.invalid);
        } else if (err instanceof ExpiredEventError) {
          results[i] = { ...head, error: "outside_retention", kept_from: err.keptFrom };
        } else {
          console.error(`[attendance/batch] row failed: ${(err as Error)?.name ?? "Error"}`);
          results[i] = { ...head, error: "internal_error" };
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, records.length) }, worker));
  return { results, counts: { recorded, failed } };
}

export async function forgetPerson(store: Store, community: string, ids: Identifiers) {
  const id = identifyOrThrow(ids);
  return withInvalid(await store.forget(community, id.hashes), id.invalid);
}

export interface ExportedEvent { event_id: string; event_date: string; outcome: Outcome }

/**
 * Right of access (PDPA s.13): everything stored about one person in this
 * community, plus their current score. Never returns identifiers.
 */
export async function exportPerson(store: Store, community: string, ids: Identifiers, now = new Date()) {
  const id = identifyOrThrow(ids);
  const found = await store.lookup(community, id.hashes);
  const events: ExportedEvent[] = Object.entries(found.events)
    .map(([eventId, e]) => ({ event_id: eventId, event_date: e.eventDate, outcome: e.outcome }))
    .sort((a, b) => a.event_date.localeCompare(b.event_date) || a.event_id.localeCompare(b.event_id));
  return withInvalid({
    matched: found.matched,
    events,
    score: computeScore(toHistory(found.events, now), now, halfLifeDays()),
    retention: { kept_from: cutoffDate(now) },
  }, id.invalid);
}
