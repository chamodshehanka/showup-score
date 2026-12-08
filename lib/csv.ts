import Papa from "papaparse";
import { normalizeEmail, normalizeNic, normalizePhone } from "@/lib/normalize";
import type { Outcome } from "@/lib/score";

// CSV to attendance records, shared by `npm run import` and the dashboard.
// Only identifier columns and the outcome are ever read from a row: names,
// company, title and anything else in an export stay on the organizer's machine.

export type Preset = "auto" | "bevy" | "google-forms";
export const PRESETS: readonly Preset[] = ["auto", "bevy", "google-forms"];

export interface Table {
  headers: string[];
  rows: Record<string, string>[];
}

export interface ColumnMap {
  email?: string;
  phone?: string;
  nic?: string;
  checkedIn?: string;
  outcome?: string;
}

export interface Identifiers {
  email?: string;
  phone?: string;
  nic?: string;
}

export interface AttendanceRow extends Identifiers {
  ref: string;
  event_id: string;
  event_date: string;
  outcome: Outcome;
}

export interface RowProblem {
  /** spreadsheet row number: the header is row 1 */
  row: number;
  file?: string;
  reason: "no_identifier" | "unknown_check_in" | "unknown_outcome";
}

export interface BuildResult {
  records: AttendanceRow[];
  problems: RowProblem[];
  counts: { attended: number; no_show: number; released_seat: number; skipped: number; attended_not_selected: number };
}

export function parseCsv(text: string): Table {
  const out = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  const headers = (out.meta.fields ?? []).filter(Boolean);
  return { headers, rows: out.data };
}

const key = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

// Header names seen in Bevy, Google Forms and common sheets, compared after key().
const CANDIDATES: Record<keyof ColumnMap, string[]> = {
  email: ["email", "emailaddress", "e-mail", "mail", "emailid"],
  phone: ["phone", "phonenumber", "mobile", "mobilenumber", "contactnumber", "whatsapp", "whatsappnumber", "telephone"],
  nic: ["nic", "nicnumber", "nicno", "nationalidentitycard", "nationalidentitycardnumber", "nationalid"],
  checkedIn: ["checkedin", "checkin", "checkedinstatus", "attended", "present", "attendance"],
  outcome: ["outcome"],
};

const PRESET_KINDS: Record<Preset, (keyof Identifiers)[]> = {
  auto: ["email", "phone", "nic"],
  // Bevy exports carry email only (plus names, company and title, which are ignored).
  bevy: ["email"],
  "google-forms": ["email", "phone", "nic"],
};

function find(headers: string[], names: string[]): string | undefined {
  const wanted = new Set(names.map(key));
  return headers.find((h) => wanted.has(key(h)));
}

/** Pick columns by preset and common names; explicit overrides win. Throws if an override is not a header. */
export function detectColumns(headers: string[], preset: Preset = "auto", overrides: ColumnMap = {}): ColumnMap {
  const map: ColumnMap = {};
  for (const kind of PRESET_KINDS[preset]) map[kind] = find(headers, CANDIDATES[kind]);
  map.checkedIn = find(headers, CANDIDATES.checkedIn);
  map.outcome = find(headers, CANDIDATES.outcome);
  for (const [k, v] of Object.entries(overrides) as [keyof ColumnMap, string | undefined][]) {
    if (v === undefined) continue;
    if (!headers.includes(v)) throw new Error(`column "${v}" is not in the file (columns: ${headers.join(", ")})`);
    map[k] = v;
  }
  return map;
}

const YES = new Set(["yes", "y", "true", "1", "x", "checkedin", "checked", "attended", "present"]);
const NO = new Set(["no", "n", "false", "0", "", "notcheckedin", "absent", "noshow", "notattended"]);

/** yes/no/true/false/1/0/x/"checked in" and similar; null when unrecognised. */
export function parseCheckIn(value: string | undefined): boolean | null {
  const v = key(value ?? "");
  if (YES.has(v)) return true;
  if (NO.has(v)) return false;
  return null;
}

export function parseOutcome(value: string | undefined): Outcome | null {
  const v = key(value ?? "");
  if (v === "attended" || v === "checkedin" || v === "present") return "attended";
  if (v === "noshow" || v === "absent" || v === "didnotattend") return "no_show";
  if (v === "releasedseat" || v === "released" || v === "cancelled" || v === "canceled") return "released_seat";
  return null;
}

function identifiers(row: Record<string, string>, map: ColumnMap): Identifiers {
  const ids: Identifiers = {};
  for (const kind of ["email", "phone", "nic"] as const) {
    const col = map[kind];
    const v = col ? (row[col] ?? "").trim() : "";
    if (v) ids[kind] = v;
  }
  return ids;
}

/** Normalised identifiers as match keys, so two exports can be joined locally. */
function matchKeys(ids: Identifiers): string[] {
  const keys: string[] = [];
  const e = ids.email && normalizeEmail(ids.email);
  const p = ids.phone && normalizePhone(ids.phone);
  const n = ids.nic && normalizeNic(ids.nic);
  if (e) keys.push(`email:${e}`);
  if (p) keys.push(`phone:${p}`);
  if (n) keys.push(`nic:${n}`);
  return keys;
}

const emptyCounts = () => ({ attended: 0, no_show: 0, released_seat: 0, skipped: 0, attended_not_selected: 0 });

export interface EventInfo {
  eventId: string;
  eventDate: string;
}

/**
 * One file listing the selected people, with a check-in or outcome column.
 * Rows whose check-in value is not recognised are skipped and reported.
 */
export function recordsFromSingle(table: Table, map: ColumnMap, event: EventInfo, file?: string): BuildResult {
  if (!map.checkedIn && !map.outcome) throw new Error("no check-in or outcome column found; pass one explicitly");
  if (!map.email && !map.phone && !map.nic) throw new Error("no email, phone or NIC column found; pass one explicitly");
  const res: BuildResult = { records: [], problems: [], counts: emptyCounts() };
  table.rows.forEach((row, i) => {
    const rowNo = i + 2;
    const ids = identifiers(row, map);
    if (!ids.email && !ids.phone && !ids.nic) {
      res.problems.push({ row: rowNo, file, reason: "no_identifier" });
      res.counts.skipped++;
      return;
    }
    let outcome: Outcome | null;
    if (map.outcome) {
      outcome = parseOutcome(row[map.outcome]);
      if (!outcome) {
        res.problems.push({ row: rowNo, file, reason: "unknown_outcome" });
        res.counts.skipped++;
        return;
      }
    } else {
      const c = parseCheckIn(row[map.checkedIn!]);
      if (c === null) {
        res.problems.push({ row: rowNo, file, reason: "unknown_check_in" });
        res.counts.skipped++;
        return;
      }
      outcome = c ? "attended" : "no_show";
    }
    res.counts[outcome]++;
    res.records.push({ ref: `row-${rowNo}`, ...ids, event_id: event.eventId, event_date: event.eventDate, outcome });
  });
  return res;
}

/**
 * Two files: everyone who was selected (or registered), and everyone who
 * checked in. Selected people found in the check-in list attended; the rest
 * were no-shows. People who checked in without being selected are counted
 * but not recorded, since the score is about selected people.
 */
export function recordsFromPair(
  selected: Table, selectedMap: ColumnMap,
  attended: Table, attendedMap: ColumnMap,
  event: EventInfo,
): BuildResult {
  for (const [name, map] of [["selected", selectedMap], ["attended", attendedMap]] as const) {
    if (!map.email && !map.phone && !map.nic) throw new Error(`no email, phone or NIC column found in the ${name} file`);
  }
  const res: BuildResult = { records: [], problems: [], counts: emptyCounts() };
  const present = new Set<string>();
  attended.rows.forEach((row, i) => {
    const keys = matchKeys(identifiers(row, attendedMap));
    if (keys.length === 0) res.problems.push({ row: i + 2, file: "attended", reason: "no_identifier" });
    for (const k of keys) present.add(k);
  });
  const selectedKeys = new Set<string>();
  selected.rows.forEach((row, i) => {
    const rowNo = i + 2;
    const ids = identifiers(row, selectedMap);
    const keys = matchKeys(ids);
    if (keys.length === 0) {
      res.problems.push({ row: rowNo, file: "selected", reason: "no_identifier" });
      res.counts.skipped++;
      return;
    }
    for (const k of keys) selectedKeys.add(k);
    const outcome: Outcome = keys.some((k) => present.has(k)) ? "attended" : "no_show";
    res.counts[outcome]++;
    res.records.push({ ref: `row-${rowNo}`, ...ids, event_id: event.eventId, event_date: event.eventDate, outcome });
  });
  attended.rows.forEach((row) => {
    const keys = matchKeys(identifiers(row, attendedMap));
    if (keys.length > 0 && !keys.some((k) => selectedKeys.has(k))) res.counts.attended_not_selected++;
  });
  return res;
}

/** Rows to score: identifiers plus a row ref, nothing else. */
export function applicantsFrom(table: Table, map: ColumnMap): { applicants: (Identifiers & { ref: string })[]; problems: RowProblem[] } {
  const applicants: (Identifiers & { ref: string })[] = [];
  const problems: RowProblem[] = [];
  table.rows.forEach((row, i) => {
    const ids = identifiers(row, map);
    if (!ids.email && !ids.phone && !ids.nic) problems.push({ row: i + 2, reason: "no_identifier" });
    else applicants.push({ ref: `row-${i + 2}`, ...ids });
  });
  return { applicants, problems };
}

export function chunk<T>(xs: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}
