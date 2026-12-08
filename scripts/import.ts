// Import one event's attendance from CSV exports.
//
//   One file with a check-in (or outcome) column:
//     SHOWUP_API_KEY=k_... npm run import -- --url https://host \
//       --file devfest-2025.csv --event-id devfest-2025 --event-date 2025-11-29
//
//   Two files, everyone selected plus everyone who checked in (Bevy):
//     SHOWUP_API_KEY=k_... npm run import -- --url https://host --preset bevy \
//       --selected registrants.csv --attended checked-in.csv \
//       --event-id devfest-2025 --event-date 2025-11-29
//
// Only email, phone, NIC and the outcome are sent. Names and other columns never
// leave this machine, and nothing personal is printed: problems are reported by
// row number. The key is read from SHOWUP_API_KEY so it stays out of shell history.

import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  chunk, detectColumns, parseCsv, PRESETS, recordsFromPair, recordsFromSingle,
  type BuildResult, type ColumnMap, type Preset,
} from "../lib/csv";

const BATCH = 1000;
const MAX_RETRIES = 5;

const USAGE = `usage: npm run import -- --event-id ID --event-date YYYY-MM-DD
         (--file FILE | --selected FILE --attended FILE)
         [--url URL] [--preset auto|bevy|google-forms] [--dry-run]
         [--email-col NAME] [--phone-col NAME] [--nic-col NAME]
         [--checked-in-col NAME] [--outcome-col NAME]
env:   SHOWUP_API_KEY (required unless --dry-run), SHOWUP_API_URL (default for --url)`;

function fail(msg: string): never {
  console.error(`${msg}\n\n${USAGE}`);
  process.exit(1);
}

const { values: a } = parseArgs({
  options: {
    url: { type: "string" },
    file: { type: "string" },
    selected: { type: "string" },
    attended: { type: "string" },
    "event-id": { type: "string" },
    "event-date": { type: "string" },
    preset: { type: "string", default: "auto" },
    "email-col": { type: "string" },
    "phone-col": { type: "string" },
    "nic-col": { type: "string" },
    "checked-in-col": { type: "string" },
    "outcome-col": { type: "string" },
    "dry-run": { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
  strict: true,
});

if (a.help) {
  console.log(USAGE);
  process.exit(0);
}

const eventId = a["event-id"] ?? fail("--event-id is required");
const eventDate = a["event-date"] ?? fail("--event-date is required");
if (!/^[A-Za-z0-9._-]{1,100}$/.test(eventId)) fail("--event-id: 1-100 letters, digits, '.', '_' or '-'");
if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate) || Number.isNaN(Date.parse(`${eventDate}T00:00:00Z`))) fail("--event-date must be YYYY-MM-DD");
const preset = a.preset as Preset;
if (!PRESETS.includes(preset)) fail(`--preset must be one of ${PRESETS.join(", ")}`);
const twoFile = !!(a.selected || a.attended);
if (twoFile ? !(a.selected && a.attended) || a.file : !a.file) fail("pass either --file, or both --selected and --attended");

const overrides: ColumnMap = {
  email: a["email-col"],
  phone: a["phone-col"],
  nic: a["nic-col"],
  checkedIn: a["checked-in-col"],
  outcome: a["outcome-col"],
};

function load(path: string) {
  try {
    return parseCsv(readFileSync(path, "utf8"));
  } catch (err) {
    fail(`cannot read ${path}: ${(err as Error).message}`);
  }
}

function describe(name: string, map: ColumnMap) {
  const cols = Object.entries(map).filter(([, v]) => v).map(([k, v]) => `${k}="${v}"`);
  console.log(`${name}: using ${cols.join(", ") || "no columns"}`);
}

let built: BuildResult;
try {
  const event = { eventId, eventDate };
  if (twoFile) {
    const sel = load(a.selected!);
    const att = load(a.attended!);
    const selMap = detectColumns(sel.headers, preset, overrides);
    const attMap = detectColumns(att.headers, preset, overrides);
    describe("selected", selMap);
    describe("attended", attMap);
    built = recordsFromPair(sel, selMap, att, attMap, event);
  } else {
    const t = load(a.file!);
    const map = detectColumns(t.headers, preset, overrides);
    describe("file", map);
    built = recordsFromSingle(t, map, event);
  }
} catch (err) {
  fail((err as Error).message);
}

const c = built.counts;
console.log(`\n${built.records.length} records for ${eventId} (${eventDate}): ${c.attended} attended, ${c.no_show} no-show, ${c.released_seat} released`);
if (c.attended_not_selected) console.log(`${c.attended_not_selected} checked in without being selected (not recorded)`);
for (const p of built.problems) console.log(`  skipped ${p.file ? `${p.file} ` : ""}row ${p.row}: ${p.reason}`);

if (a["dry-run"]) {
  console.log("\ndry run: nothing sent");
  process.exit(0);
}

const key = process.env.SHOWUP_API_KEY ?? fail("SHOWUP_API_KEY is not set");
const base = (a.url ?? process.env.SHOWUP_API_URL ?? fail("pass --url or set SHOWUP_API_URL")).replace(/\/$/, "");

interface RowResult { index: number; ref?: string; error?: string }

async function post(records: unknown[]): Promise<{ results: RowResult[]; counts: { recorded: number; failed: number } }> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${base}/api/v1/attendance/batch`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ records }),
    });
    if (res.status === 429 && attempt < MAX_RETRIES) {
      const wait = Number(res.headers.get("retry-after")) || 30;
      console.log(`rate limited, waiting ${wait}s`);
      await new Promise((r) => setTimeout(r, wait * 1000));
      continue;
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${body.error ?? "request failed"}`);
    return body;
  }
}

let recorded = 0;
let failed = 0;
try {
  for (const part of chunk(built.records, BATCH)) {
    const r = await post(part);
    recorded += r.counts.recorded;
    failed += r.counts.failed;
    for (const row of r.results) if (row.error) console.log(`  failed ${row.ref ?? `#${row.index}`}: ${row.error}`);
  }
} catch (err) {
  console.error(`\nstopped: ${(err as Error).message}. ${recorded} recorded so far; re-running is safe.`);
  process.exit(1);
}
console.log(`\ndone: ${recorded} recorded, ${failed} failed`);
process.exit(failed ? 1 : 0);
