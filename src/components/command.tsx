"use client";

import { useState } from "react";

// A shell command as it should be pasted: shown whole (the block scrolls sideways on a phone rather
// than wrapping, so a line break is never mistaken for a new command), with a copy button that
// says what happened.
export function Command({ label, children }: { label: string; children: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(children);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2400);
  }

  return (
    <figure className="min-w-0 border border-divider bg-surface-raised">
      <figcaption className="flex min-h-11 items-center justify-between gap-4 border-b border-divider pl-4">
        <span className="font-mono text-label uppercase wdth-data text-text-muted">{label}</span>
        <button
          type="button"
          onClick={copy}
          className="flex min-h-11 min-w-20 items-center justify-center border-l border-divider px-4 font-mono text-label uppercase wdth-data text-text-muted hover:text-text"
        >
          <span aria-live="polite">{state === "copied" ? "Copied" : state === "failed" ? "Select and copy" : "Copy"}</span>
        </button>
      </figcaption>
      <pre
        tabIndex={0}
        aria-label={`${label}, command`}
        className="overflow-x-auto p-4 font-mono text-small wdth-data leading-relaxed"
      >
        <code>{children}</code>
      </pre>
    </figure>
  );
}
