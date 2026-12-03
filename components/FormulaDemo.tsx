"use client";

import { useState } from "react";
import { demoScore } from "@/lib/score";

// Runs the exact function the API uses, so the demo can never drift from it.

const CONTROLS = [
  { id: "att", label: "Times attended", max: 10, initial: 2 },
  { id: "ns", label: "Times ghosted", max: 10, initial: 1 },
  { id: "rel", label: "Seats released in advance", max: 10, initial: 1, hint: "Releasing a seat never counts against anyone." },
  { id: "age", label: "How long ago (months)", max: 48, initial: 6 },
] as const;

type Id = (typeof CONTROLS)[number]["id"];

export default function FormulaDemo({ halfLifeDays }: { halfLifeDays: number }) {
  const [v, setV] = useState<Record<Id, number>>({ att: 2, ns: 1, rel: 1, age: 6 });
  const r = demoScore(v.att, v.ns, v.rel, v.age, halfLifeDays);

  return (
    <div className="demo">
      <form className="panel" onSubmit={(e) => e.preventDefault()}>
        {CONTROLS.map((c, i) => (
          <div className="ctrl" key={c.id} style={i === CONTROLS.length - 1 ? { marginBottom: 0 } : undefined}>
            <label htmlFor={c.id}>{c.label}</label>
            <output htmlFor={c.id}>{v[c.id]}</output>
            <input id={c.id} type="range" min={0} max={c.max} value={v[c.id]} onChange={(e) => setV({ ...v, [c.id]: Number(e.target.value) })} />
            {"hint" in c && <span className="hint">{c.hint}</span>}
          </div>
        ))}
      </form>
      <div className="panel result" aria-live="polite">
        <div>
          <span className="kicker">ShowUp Score</span>
          <div className="score-big">{r.score.toFixed(2)}</div>
          <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 14, flexWrap: "wrap" }}>
            <span className={`pill t-${r.tier}`}>{r.tier}</span>
            <span style={{ color: "var(--muted)" }}>{r.summary}</span>
            <span style={{ color: "var(--muted)" }}>· confidence {r.confidence}</span>
          </div>
        </div>
        <div>
          <div className="meter">
            <div className="pin" style={{ left: `${r.score * 100}%` }} />
          </div>
          <div className="scale">
            <span>0 risky</span>
            <span>0.50</span>
            <span>0.75 reliable</span>
            <span>1</span>
          </div>
        </div>
        <div className="formula">
          w = 0.5 ^ (age / {halfLifeDays} days)
          <br />
          score = (Σ attended·w + 1) / (Σ selected·w + 2)
          <br />
          Nobody is marked risky before two selections.
        </div>
      </div>
    </div>
  );
}
