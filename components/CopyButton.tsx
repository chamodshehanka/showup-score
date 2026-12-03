"use client";

import { useState } from "react";

// Pass `text` from server components; `getText` only from client components.
export default function CopyButton({ text, getText, className, label = "Copy" }: {
  text?: string;
  getText?: () => string;
  className?: string;
  label?: string;
}) {
  const [state, setState] = useState<"idle" | "ok" | "fail">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(getText ? getText() : (text ?? ""));
      setState("ok");
    } catch {
      setState("fail");
    }
    setTimeout(() => setState("idle"), 1600);
  }

  return (
    <button type="button" className={className} onClick={copy}>
      {state === "ok" ? "Copied" : state === "fail" ? "Select and copy" : label}
    </button>
  );
}
