"use client";

import { useRef, type ReactNode } from "react";
import CopyButton from "./CopyButton";

export default function CodeBox({ label, children, id, hidden, role, labelledBy }: {
  label?: string;
  children: ReactNode;
  id?: string;
  hidden?: boolean;
  role?: string;
  labelledBy?: string;
}) {
  const pre = useRef<HTMLPreElement>(null);
  return (
    <div className="codebox" id={id} hidden={hidden} role={role} aria-labelledby={labelledBy}>
      {label && <span className="lbl">{label}</span>}
      <CopyButton className="copy" getText={() => pre.current?.innerText ?? ""} />
      <pre ref={pre}>
        <code>{children}</code>
      </pre>
    </div>
  );
}
