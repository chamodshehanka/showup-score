import type { ReactNode } from "react";

// Tiny highlighter for the docs snippets: JSON keys, strings and comments.
// Comments must start a line or follow whitespace, so URLs are left alone.
const TOKEN = /("(?:[^"\\\n]|\\.)*")(\s*:)?|('(?:[^'\\]|\\.)*')|((?<=^|[ \t])(?:\/\/|#)[^\n]*)/gm;

export function hl(code: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of code.matchAll(TOKEN)) {
    if (m.index > last) out.push(code.slice(last, m.index));
    if (m[1] !== undefined) {
      out.push(<span key={i++} className={m[2] !== undefined ? "c-k" : "c-s"}>{m[1]}</span>);
      if (m[2]) out.push(m[2]);
    } else if (m[3] !== undefined) {
      out.push(<span key={i++} className="c-s">{m[3]}</span>);
    } else {
      out.push(<span key={i++} className="c-c">{m[4]}</span>);
    }
    last = m.index + m[0].length;
  }
  if (last < code.length) out.push(code.slice(last));
  return out;
}
