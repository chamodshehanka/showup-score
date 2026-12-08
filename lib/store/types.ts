import type { Outcome } from "@/lib/score";

// Storage contract. Every call is scoped to one community, and the only
// identifiers a store ever sees are HMAC hashes from lib/identity.ts.

export interface StoredEvent {
  outcome: Outcome;
  /** YYYY-MM-DD */
  eventDate: string;
  /** ms since epoch, used to pick the newest when records merge */
  updatedAt: number;
}

export type EventMap = Record<string, StoredEvent>;

export interface AttendanceRecord {
  eventId: string;
  eventDate: string;
  outcome: Outcome;
}

export interface LookupResult {
  matched: boolean;
  events: EventMap;
}

export interface RecordResult {
  /** true when no existing person matched and a new one was created */
  created: boolean;
  /** how many separately stored people were merged into this one */
  merged: number;
}

export interface Store {
  /** Read only. If the hashes span people that were never merged, their events are combined. */
  lookup(community: string, hashes: string[]): Promise<LookupResult>;
  /** Read only, one result per hash set, in order. */
  lookupMany(community: string, hashSets: string[][]): Promise<LookupResult[]>;
  /** Upsert one outcome. Same eventId overwrites. Links every hash to one person, merging if needed. */
  recordOutcome(community: string, hashes: string[], record: AttendanceRecord): Promise<RecordResult>;
  /** Delete every matched person and all identifiers linked to them. */
  forget(community: string, hashes: string[]): Promise<{ deleted: boolean }>;
  /**
   * Retention: across every community, delete events dated before `cutoff`
   * (YYYY-MM-DD). People left with no events are deleted with their identifiers.
   */
  purgeBefore(cutoff: string): Promise<PurgeResult>;
}

export interface PurgeResult {
  /** events deleted */
  events: number;
  /** people deleted because nothing was left */
  people: number;
}

/** Split an event map into the events kept and the number dropped. */
export function dropBefore(events: EventMap, cutoff: string): { kept: EventMap; dropped: number } {
  const kept: EventMap = {};
  let dropped = 0;
  for (const [id, ev] of Object.entries(events)) {
    if (ev.eventDate < cutoff) dropped++;
    else kept[id] = ev;
  }
  return { kept, dropped };
}

export const COMMUNITY_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;
export const EVENT_ID_RE = /^[A-Za-z0-9._-]{1,100}$/;

export function assertCommunity(community: string): void {
  if (!COMMUNITY_RE.test(community)) throw new Error("invalid community id");
}

/** Combine event maps; for the same eventId the newest updatedAt wins (ties keep `into`). */
export function mergeEvents(into: EventMap, from: EventMap): EventMap {
  const out: EventMap = { ...into };
  for (const [id, ev] of Object.entries(from)) {
    const cur = out[id];
    if (!cur || ev.updatedAt > cur.updatedAt) out[id] = ev;
  }
  return out;
}

export function unique<T>(xs: Iterable<T>): T[] {
  return [...new Set(xs)];
}
