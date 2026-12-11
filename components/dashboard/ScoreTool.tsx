"use client";

import { useState } from "react";
import { applicantsFrom, chunk, detectColumns, parseCsv, PRESETS, type ColumnMap, type Preset, type RowProblem, type Table } from "@/lib/csv";
import type { Result } from "@/lib/dashboard";
import { downloadCsv } from "./csv-download";

// The CSV is parsed in the browser. Only email, phone, NIC and a row ref are
// sent to the server; results are joined back here and never leave the page
// unless the organizer downloads them.

interface Scored { ref?: string; tier?: string; score?: number; confidence?: string; summary?: string; error?: string }
type ScoreAction = (input: unknown) => Promise<Result<{ results: Scored[]; counts: Record<string, number> }>>;

const OUT = ["ShowUp tier", "ShowUp score", "ShowUp confidence", "ShowUp summary"];
const TIER_ORDER: Record<string, number> = { reliable: 0, ok: 1, new: 2, risky: 3 };

export default function ScoreTool({ action }: { action: ScoreAction }) {
  const [table, setTable] = useState<Table | null>(null);
  const [fileName, setFileName] = useState("");
  const [preset, setPreset] = useState<Preset>("auto");
  const [map, setMap] = useState<ColumnMap>({});
  const [problems, setProblems] = useState<RowProblem[]>([]);
  const [results, setResults] = useState<Map<string, Scored> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onFile(f: File | undefined, p = preset) {
    setResults(null);
    setError(null);
    if (!f) return;
    const t = parseCsv(await f.text());
    setTable(t);
    setFileName(f.name);
    setMap(detectColumns(t.headers, p));
  }

  async function score() {
    if (!table) return;
    setBusy(true);
    setError(null);
    const { applicants, problems } = applicantsFrom(table, map);
    setProblems(problems);
    const out = new Map<string, Scored>();
    try {
      for (const part of chunk(applicants, 1000)) {
        const r = await action({ applicants: part });
        if (!r.ok) {
          setError(r.message ?? r.error);
          return;
        }
        for (const row of r.data.results) if (row.ref) out.set(row.ref, row);
      }
      setResults(out);
    } finally {
      setBusy(false);
    }
  }

  function download() {
    if (!table || !results) return;
    const rows = table.rows.map((row, i) => {
      const s = results.get(`row-${i + 2}`);
      return { ...row, [OUT[0]]: s?.tier ?? s?.error ?? "", [OUT[1]]: s?.score ?? "", [OUT[2]]: s?.confidence ?? "", [OUT[3]]: s?.summary ?? "" };
    });
    downloadCsv(fileName.replace(/\.csv$/i, "") + "-scored.csv", [...table.headers, ...OUT], rows);
  }

  const idCols = (["email", "phone", "nic"] as const).filter((k) => map[k]);
  const sorted = results ? [...results.values()].sort((a, b) => (TIER_ORDER[a.tier ?? ""] ?? 9) - (TIER_ORDER[b.tier ?? ""] ?? 9)) : [];
  const counts = sorted.reduce<Record<string, number>>((c, r) => ({ ...c, [r.tier ?? "error"]: (c[r.tier ?? "error"] ?? 0) + 1 }), {});

  return (
    <div className="dash-tool">
      <div className="panel dash-form">
        <label>Applicant list (CSV)<input type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} /></label>
        <label>Export from
          <select value={preset} onChange={(e) => { const p = e.target.value as Preset; setPreset(p); if (table) setMap(detectColumns(table.headers, p)); }}>
            {PRESETS.map((p) => <option key={p} value={p}>{p === "auto" ? "Any sheet" : p === "bevy" ? "Bevy" : "Google Forms"}</option>)}
          </select>
        </label>
        {table && (
          <p className="dash-note">
            {table.rows.length} rows. Sending only {idCols.length ? idCols.map((k) => `"${map[k]}"`).join(", ") : "nothing: no email, phone or NIC column found"}.
          </p>
        )}
        <button className="btn primary" onClick={score} disabled={!table || busy || idCols.length === 0}>{busy ? "Scoring…" : "Score list"}</button>
        {error && <p className="dash-error" role="alert">{error}</p>}
      </div>

      {results && (
        <>
          <div className="dash-row">
            <p>
              {Object.entries(counts).map(([t, n]) => <span key={t} className={`pill t-${t}`} style={{ marginRight: 8 }}>{t} {n}</span>)}
              {problems.length > 0 && <span className="dash-note"> {problems.length} rows had no email, phone or NIC.</span>}
            </p>
            <button className="btn ghost" onClick={download}>Download with scores</button>
          </div>
          <p className="dash-note">Use the tier to sort and prioritise. A person makes every final decision; never reject anyone on the score alone. New applicants score as <em>new</em>, not risky.</p>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Row</th><th>Tier</th><th>Score</th><th>Confidence</th><th>History</th></tr></thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.ref}>
                    <td>{r.ref?.replace("row-", "")}</td>
                    <td>{r.tier ? <span className={`pill t-${r.tier}`}>{r.tier}</span> : r.error}</td>
                    <td>{r.score ?? ""}</td>
                    <td>{r.confidence ?? ""}</td>
                    <td>{r.summary ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
