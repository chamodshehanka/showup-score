"use client";

import { useState, type ReactNode } from "react";
import CodeBox from "./CodeBox";

export default function CodeTabs({ tabs, label }: { tabs: { id: string; title: string; code: ReactNode }[]; label: string }) {
  const [active, setActive] = useState(tabs[0].id);
  return (
    <>
      <div className="tabs" role="tablist" aria-label={label}>
        {tabs.map((t) => (
          <button key={t.id} role="tab" id={`t-${t.id}`} aria-selected={active === t.id} aria-controls={`tab-${t.id}`} onClick={() => setActive(t.id)}>
            {t.title}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <CodeBox key={t.id} id={`tab-${t.id}`} role="tabpanel" labelledBy={`t-${t.id}`} hidden={active !== t.id}>
          {t.code}
        </CodeBox>
      ))}
    </>
  );
}
