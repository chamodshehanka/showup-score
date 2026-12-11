"use client";

import { useState } from "react";
import { chunk, detectColumns, parseCsv, PRESETS, recordsFromPair, recordsFromSingle, type BuildResult, type Preset, type Table } from "@/lib/csv";
import type { Result } from "@/lib/dashboard";

// Same rules as `npm run import`: files are read in the browser and only
// identifiers, the event and the outcome are sent.

type ImportAction = (input: unknown) => Promise<Result<{ results: { index: number; ref?: string; error?: string }[]; counts: { recorded: number; failed: number } }>>;

export default function ImportTool({ action, today }: { action: ImportAction; today: string }) {
  const [mode, setMode] = useState<"single" | "pair">("pair");
  const [preset, setPreset] = useState<Preset>("bevy");
  const [eventId, setEventId] = useState("");
  const [eventDate, setEventDate] = useState(today);
  const [files, setFiles] = useState<{ single?: Table; selected?: Table; attended?: Table }>({});
  const [built, setBuilt] = useState<BuildResult | null>(null);
  const [done, setDone] = useState<{ recorded: number; failed: { ref?: string; error?: string }[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(which: "single" | "selected" | "attended", f: File | undefined) {
    setBuilt(null);
    setDone(null);
    setFiles((cur) => ({ ...cur, [which]: undefined }));
    if (f) {
      const t = parseCsv(await f.text());
      setFiles((cur) => ({ ...cur, [which]: t }));
    }
  }

  function preview() {
    setError(null);
    setDone(null);
    try {
      if (!/^[A-Za-z0-9._-]{1,100}$/.test(eventId)) throw new Error("Event id: letters, digits, '.', '_' or '-' only, for example devfest-2026.");
      const event = { eventId, eventDate };
      if (mode === "single") {
        if (!files.single) throw new Error("Choose a file.");
        setBuilt(recordsFromSingle(files.single, detectColumns(files.single.headers, preset), event));
      } else {
        if (!files.selected || !files.attended) throw new Error("Choose both files.");
        setBuilt(recordsFromPair(files.selected, detectColumns(files.selected.headers, preset), files.attended, detectColumns(files.attended.headers, preset), event));
      }
    } catch (err) {
      setBuilt(null);
      setError((err as Error).message);
    }
  }

  async function send() {
    if (!built) return;
    setBusy(true);
    setError(null);
    let recorded = 0;
    const failed: { ref?: string; error?: string }[] = [];
    try {
      for (const part of chunk(built.records, 1000)) {
        const r = await action({ records: part });
        if (!r.ok) {
          setError(r.message ?? r.error);
          break;
        }
        recorded += r.data.counts.recorded;
        failed.push(...r.data.results.filter((x) => x.error));
      }
      setDone({ recorded, failed });
    } finally {
      setBusy(false);
    }
  }

  const c = built?.counts;
  return (
    <div className="dash-tool">
      <div className="panel dash-form">
        <fieldset className="dash-radio">
          <legend>Files</legend>
          <label><input type="radio" checked={mode === "pair"} onChange={() => { setMode("pair"); setBuilt(null); }} /> Two lists: everyone selected, and everyone who checked in</label>
          <label><input type="radio" checked={mode === "single"} onChange={() => { setMode("single"); setBuilt(null); }} /> One list with a check-in or outcome column</label>
        </fieldset>
        {mode === "pair" ? (
          <>
            <label>Selected (or registered)<input type="file" accept=".csv,text/csv" onChange={(e) => load("selected", e.target.files?.[0])} /></label>
            <label>Checked in<input type="file" accept=".csv,text/csv" onChange={(e) => load("attended", e.target.files?.[0])} /></label>
          </>
        ) : (
          <label>Selected people with check-in<input type="file" accept=".csv,text/csv" onChange={(e) => load("single", e.target.files?.[0])} /></label>
        )}
        <label>Export from
          <select value={preset} onChange={(e) => { setPreset(e.target.value as Preset); setBuilt(null); }}>
            {PRESETS.map((p) => <option key={p} value={p}>{p === "auto" ? "Any sheet" : p === "bevy" ? "Bevy" : "Google Forms"}</option>)}
          </select>
        </label>
        <div className="dash-pair">
          <label>Event id<input value={eventId} onChange={(e) => { setEventId(e.target.value.trim()); setBuilt(null); }} placeholder="devfest-2026" /></label>
          <label>Event date<input type="date" value={eventDate} onChange={(e) => { setEventDate(e.target.value); setBuilt(null); }} /></label>
        </div>
        <button className="btn ghost" onClick={preview}>Check files</button>
        {error && <p className="dash-error" role="alert">{error}</p>}
      </div>

      {built && c && (
        <div className="panel">
          <p><strong>{built.records.length}</strong> people for <code>{eventId}</code> on {eventDate}: {c.attended} attended, {c.no_show} no-show{c.released_seat ? `, ${c.released_seat} released` : ""}.</p>
          {c.attended_not_selected > 0 && <p className="dash-note">{c.attended_not_selected} checked in without being selected. They are not recorded.</p>}
          {built.problems.length > 0 && (
            <details>
              <summary>{built.problems.length} rows skipped</summary>
              <ul>{built.problems.map((p, i) => <li key={i}>{p.file ? `${p.file} ` : ""}row {p.row}: {p.reason.replace(/_/g, " ")}</li>)}</ul>
            </details>
          )}
          <p className="dash-note">Only record people who were selected, and leave out anyone under 16. Recording the same event again overwrites earlier outcomes.</p>
          <button className="btn primary" onClick={send} disabled={busy || built.records.length === 0}>{busy ? "Recording…" : `Record ${built.records.length} people`}</button>
        </div>
      )}

      {done && (
        <div className="panel" role="status">
          <p><strong>{done.recorded}</strong> recorded{done.failed.length ? `, ${done.failed.length} failed` : ""}.</p>
          {done.failed.length > 0 && <ul>{done.failed.map((f, i) => <li key={i}>{f.ref ?? "row"}: {f.error?.replace(/_/g, " ")}</li>)}</ul>}
        </div>
      )}
    </div>
  );
}
