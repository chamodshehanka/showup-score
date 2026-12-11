import { randomUUID } from "node:crypto";
import {
  addToSummary, assertCommunity, dropBefore, mergeEvents, sortSummary, unique,
  type AttendanceRecord, type CommunitySummary, type DataRequest, type DataRequestPatch, type EventMap, type EventSummary,
  type LookupResult, type NewDataRequest, type PurgeResult, type RecordResult, type Store,
} from "./types";

// In-process store for tests and local development (SHOWUP_STORE=memory).
// Same semantics as the Firestore store. Data is lost on restart.

interface Person {
  id: string;
  createdAt: number;
  hashes: Set<string>;
  events: EventMap;
}

interface Community {
  ids: Map<string, string>;
  people: Map<string, Person>;
  requests: Map<string, DataRequest>;
}

export class MemoryStore implements Store {
  private communities = new Map<string, Community>();
  private clock = 0;

  private now(): number {
    // strictly increasing so "newest wins" is deterministic within a process
    this.clock = Math.max(this.clock + 1, Date.now());
    return this.clock;
  }

  private community(c: string): Community {
    assertCommunity(c);
    let com = this.communities.get(c);
    if (!com) {
      com = { ids: new Map(), people: new Map(), requests: new Map() };
      this.communities.set(c, com);
    }
    return com;
  }

  private matchedPeople(com: Community, hashes: string[]): Person[] {
    const pids = unique(hashes.map((h) => com.ids.get(h)).filter((p): p is string => !!p));
    return pids.map((p) => com.people.get(p)!).filter(Boolean);
  }

  async lookup(community: string, hashes: string[]): Promise<LookupResult> {
    const people = this.matchedPeople(this.community(community), hashes);
    const events = people.reduce<EventMap>((acc, p) => mergeEvents(acc, p.events), {});
    return { matched: people.length > 0, events: structuredClone(events) };
  }

  async lookupMany(community: string, hashSets: string[][]): Promise<LookupResult[]> {
    return Promise.all(hashSets.map((hs) => this.lookup(community, hs)));
  }

  async recordOutcome(community: string, hashes: string[], record: AttendanceRecord): Promise<RecordResult> {
    const com = this.community(community);
    const people = this.matchedPeople(com, hashes).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    const now = this.now();
    let survivor: Person;
    const created = people.length === 0;
    if (created) {
      survivor = { id: randomUUID(), createdAt: now, hashes: new Set(), events: {} };
      com.people.set(survivor.id, survivor);
    } else {
      survivor = people[0];
      for (const loser of people.slice(1)) {
        survivor.events = mergeEvents(survivor.events, loser.events);
        for (const h of loser.hashes) survivor.hashes.add(h);
        com.people.delete(loser.id);
      }
    }
    for (const h of hashes) survivor.hashes.add(h);
    for (const h of survivor.hashes) com.ids.set(h, survivor.id);
    survivor.events[record.eventId] = { outcome: record.outcome, eventDate: record.eventDate, updatedAt: now };
    return { created, merged: Math.max(0, people.length - 1) };
  }

  async forget(community: string, hashes: string[]): Promise<{ deleted: boolean }> {
    const com = this.community(community);
    const people = this.matchedPeople(com, hashes);
    for (const p of people) {
      for (const h of p.hashes) com.ids.delete(h);
      com.people.delete(p.id);
    }
    for (const h of hashes) com.ids.delete(h);
    return { deleted: people.length > 0 };
  }

  async purgeBefore(cutoff: string): Promise<PurgeResult> {
    const out: PurgeResult = { events: 0, people: 0 };
    for (const com of this.communities.values()) {
      for (const p of [...com.people.values()]) {
        const { kept, dropped } = dropBefore(p.events, cutoff);
        if (dropped === 0) continue;
        out.events += dropped;
        p.events = kept;
        if (Object.keys(kept).length === 0) {
          for (const h of p.hashes) com.ids.delete(h);
          com.people.delete(p.id);
          out.people++;
        }
      }
    }
    return out;
  }

  async summary(community: string): Promise<CommunitySummary> {
    const com = this.community(community);
    const byEvent = new Map<string, EventSummary>();
    for (const p of com.people.values()) addToSummary(byEvent, p.events);
    return { people: com.people.size, events: sortSummary(byEvent) };
  }

  async listRequests(community: string): Promise<DataRequest[]> {
    const com = this.community(community);
    return [...com.requests.values()].sort((a, b) => b.createdAt - a.createdAt).map((r) => ({ ...r }));
  }

  async addRequest(community: string, request: NewDataRequest): Promise<DataRequest> {
    const com = this.community(community);
    const r: DataRequest = { ...request, id: randomUUID(), status: "open", createdAt: this.now() };
    com.requests.set(r.id, r);
    return { ...r };
  }

  async updateRequest(community: string, id: string, patch: DataRequestPatch): Promise<DataRequest | null> {
    const com = this.community(community);
    const r = com.requests.get(id);
    if (!r) return null;
    Object.assign(r, patch);
    return { ...r };
  }
}
