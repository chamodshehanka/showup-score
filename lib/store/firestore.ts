import { randomUUID } from "node:crypto";
import { FieldPath, getFirestore, type DocumentReference, type Firestore, type QueryDocumentSnapshot, type Transaction } from "firebase-admin/firestore";
import { adminApp } from "@/lib/firebase";
import {
  addToSummary, assertCommunity, dropBefore, mergeEvents, sortSummary, unique,
  type AttendanceRecord, type CommunitySummary, type DataRequest, type DataRequestPatch, type EventMap, type EventSummary,
  type LookupResult, type NewDataRequest, type PurgeResult, type RecordResult, type Store,
} from "./types";

// Firestore layout, everything under the community so isolation is structural:
//   communities/{c}/ids/{hash}        { personId }
//   communities/{c}/people/{personId} { createdAt, hashes[], events{eventId: {outcome, eventDate, updatedAt}} }
//   communities/{c}/requests/{id}     data-subject request log, no identifiers
// Writes run in transactions so concurrent imports cannot split or lose a person.

interface IdDoc { personId: string }
interface PersonDoc { createdAt: number; hashes: string[]; events: EventMap }

const READ_CHUNK = 300;
const PURGE_PAGE = 300;

function db(): Firestore {
  return getFirestore(adminApp());
}

export class FirestoreStore implements Store {
  private readonly fs: Firestore;

  constructor(fs: Firestore = db()) {
    this.fs = fs;
  }

  private idRef(c: string, hash: string): DocumentReference {
    return this.fs.collection("communities").doc(c).collection("ids").doc(hash);
  }

  private personRef(c: string, id: string): DocumentReference {
    return this.fs.collection("communities").doc(c).collection("people").doc(id);
  }

  private async getAll(refs: DocumentReference[], tx?: Transaction) {
    if (refs.length === 0) return [];
    if (tx) return tx.getAll(...refs);
    const out = [];
    for (let i = 0; i < refs.length; i += READ_CHUNK) {
      out.push(...(await this.fs.getAll(...refs.slice(i, i + READ_CHUNK))));
    }
    return out;
  }

  /** hash -> personId for every hash that is linked */
  private async resolveIds(c: string, hashes: string[], tx?: Transaction): Promise<Map<string, string>> {
    const snaps = await this.getAll(hashes.map((h) => this.idRef(c, h)), tx);
    const map = new Map<string, string>();
    snaps.forEach((s, i) => {
      if (s.exists) map.set(hashes[i], (s.data() as IdDoc).personId);
    });
    return map;
  }

  private async loadPeople(c: string, pids: string[], tx?: Transaction): Promise<Map<string, PersonDoc>> {
    const snaps = await this.getAll(pids.map((p) => this.personRef(c, p)), tx);
    const map = new Map<string, PersonDoc>();
    snaps.forEach((s, i) => {
      if (s.exists) map.set(pids[i], s.data() as PersonDoc);
    });
    return map;
  }

  async lookup(community: string, hashes: string[]): Promise<LookupResult> {
    return (await this.lookupMany(community, [hashes]))[0];
  }

  async lookupMany(community: string, hashSets: string[][]): Promise<LookupResult[]> {
    assertCommunity(community);
    const ids = await this.resolveIds(community, unique(hashSets.flat()));
    const people = await this.loadPeople(community, unique(ids.values()));
    return hashSets.map((hashes) => {
      const pids = unique(hashes.map((h) => ids.get(h)).filter((p): p is string => !!p));
      const found = pids.map((p) => people.get(p)).filter((p): p is PersonDoc => !!p);
      const events = found.reduce<EventMap>((acc, p) => mergeEvents(acc, p.events ?? {}), {});
      return { matched: found.length > 0, events };
    });
  }

  async recordOutcome(community: string, hashes: string[], record: AttendanceRecord): Promise<RecordResult> {
    assertCommunity(community);
    const want = unique(hashes);
    return this.fs.runTransaction(async (tx) => {
      const ids = await this.resolveIds(community, want, tx);
      const pids = unique(ids.values());
      const people = await this.loadPeople(community, pids, tx);
      const now = Date.now();
      const ordered = [...people.entries()].sort(([a, pa], [b, pb]) => pa.createdAt - pb.createdAt || a.localeCompare(b));

      const created = ordered.length === 0;
      const survivorId = created ? randomUUID() : ordered[0][0];
      const survivor: PersonDoc = created
        ? { createdAt: now, hashes: [], events: {} }
        : { ...ordered[0][1], hashes: [...(ordered[0][1].hashes ?? [])], events: { ...(ordered[0][1].events ?? {}) } };

      for (const [loserId, loser] of ordered.slice(1)) {
        survivor.events = mergeEvents(survivor.events, loser.events ?? {});
        survivor.hashes.push(...(loser.hashes ?? []));
        tx.delete(this.personRef(community, loserId));
      }
      survivor.hashes = unique([...survivor.hashes, ...want]);
      const prev = survivor.events[record.eventId];
      survivor.events[record.eventId] = {
        outcome: record.outcome,
        eventDate: record.eventDate,
        updatedAt: Math.max(now, (prev?.updatedAt ?? 0) + 1),
      };

      tx.set(this.personRef(community, survivorId), survivor);
      // Repoint every identifier that does not already point at the survivor,
      // including the merged people's identifiers.
      // We read the id docs for `want`; the survivor's other hashes already point at it.
      const wanted = new Set(want);
      const alreadyLinked = new Set(created ? [] : ordered[0][1].hashes ?? []);
      for (const h of survivor.hashes) {
        const linked = wanted.has(h) ? ids.get(h) === survivorId : alreadyLinked.has(h);
        if (!linked) tx.set(this.idRef(community, h), { personId: survivorId } satisfies IdDoc);
      }
      return { created, merged: Math.max(0, ordered.length - 1) };
    });
  }

  async forget(community: string, hashes: string[]): Promise<{ deleted: boolean }> {
    assertCommunity(community);
    const want = unique(hashes);
    return this.fs.runTransaction(async (tx) => {
      const ids = await this.resolveIds(community, want, tx);
      const people = await this.loadPeople(community, unique(ids.values()), tx);
      const toDelete = new Set(want.filter((h) => ids.has(h)));
      for (const [pid, p] of people) {
        for (const h of p.hashes ?? []) toDelete.add(h);
        tx.delete(this.personRef(community, pid));
      }
      for (const h of toDelete) tx.delete(this.idRef(community, h));
      return { deleted: people.size > 0 };
    });
  }

  private purgePerson(community: string, ref: DocumentReference, cutoff: string): Promise<PurgeResult> {
    return this.fs.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return { events: 0, people: 0 };
      const person = snap.data() as PersonDoc;
      const { kept, dropped } = dropBefore(person.events ?? {}, cutoff);
      if (dropped === 0) return { events: 0, people: 0 };
      if (Object.keys(kept).length > 0) {
        tx.update(ref, { events: kept });
        return { events: dropped, people: 0 };
      }
      tx.delete(ref);
      for (const h of person.hashes ?? []) tx.delete(this.idRef(community, h));
      return { events: dropped, people: 1 };
    });
  }

  async purgeBefore(cutoff: string): Promise<PurgeResult> {
    const out: PurgeResult = { events: 0, people: 0 };
    // Events live in a map on each person, so Firestore TTL cannot expire them.
    // Walk each community's people in pages (collection-scoped queries need no
    // extra index) and fix the expired ones in a transaction each.
    const communities = await this.fs.collection("communities").listDocuments();
    for (const com of communities) {
      let last: QueryDocumentSnapshot | undefined;
      for (;;) {
        let q = com.collection("people").orderBy(FieldPath.documentId()).limit(PURGE_PAGE);
        if (last) q = q.startAfter(last);
        const page = await q.get();
        if (page.empty) break;
        last = page.docs[page.docs.length - 1];
        for (const doc of page.docs) {
          if (dropBefore((doc.data() as PersonDoc).events ?? {}, cutoff).dropped === 0) continue;
          const r = await this.purgePerson(com.id, doc.ref, cutoff);
          out.events += r.events;
          out.people += r.people;
        }
        if (page.size < PURGE_PAGE) break;
      }
    }
    return out;
  }

  private requests(c: string) {
    return this.fs.collection("communities").doc(c).collection("requests");
  }

  async summary(community: string): Promise<CommunitySummary> {
    assertCommunity(community);
    const byEvent = new Map<string, EventSummary>();
    let people = 0;
    let last: QueryDocumentSnapshot | undefined;
    for (;;) {
      let q = this.fs.collection("communities").doc(community).collection("people").select("events").orderBy(FieldPath.documentId()).limit(PURGE_PAGE);
      if (last) q = q.startAfter(last);
      const page = await q.get();
      for (const doc of page.docs) addToSummary(byEvent, (doc.data() as Pick<PersonDoc, "events">).events ?? {});
      people += page.size;
      if (page.size < PURGE_PAGE) break;
      last = page.docs[page.docs.length - 1];
    }
    return { people, events: sortSummary(byEvent) };
  }

  async listRequests(community: string): Promise<DataRequest[]> {
    assertCommunity(community);
    const snap = await this.requests(community).orderBy("createdAt", "desc").limit(500).get();
    return snap.docs.map((d) => ({ ...(d.data() as Omit<DataRequest, "id">), id: d.id }));
  }

  async addRequest(community: string, request: NewDataRequest): Promise<DataRequest> {
    assertCommunity(community);
    const ref = this.requests(community).doc();
    const r: Omit<DataRequest, "id"> = { ...request, status: "open", createdAt: Date.now() };
    await ref.set(r);
    return { ...r, id: ref.id };
  }

  async updateRequest(community: string, id: string, patch: DataRequestPatch): Promise<DataRequest | null> {
    assertCommunity(community);
    const ref = this.requests(community).doc(id);
    return this.fs.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
      tx.update(ref, clean);
      return { ...(snap.data() as Omit<DataRequest, "id">), ...clean, id };
    });
  }
}
