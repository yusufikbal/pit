"use client";

import { useEffect, useState } from "react";

export type AppMode = "live" | "manual" | "latin" | "canada";

interface Health {
  live: { configured: boolean };
}

/** PIT Live (Register search) / PIT Manual (manual entry) / PIT Latin and PIT Canada (family members abroad) switch. */
export function ModeSwitch({
  mode,
  onChange,
  showNote = true,
  dark = false,
}: {
  mode: AppMode;
  onChange: (m: AppMode) => void;
  showNote?: boolean;
  dark?: boolean;
}) {
  const [health, setHealth] = useState<Health | null>(null);
  useEffect(() => {
    if (!showNote) return;
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then(setHealth)
      .catch(() => setHealth(null));
  }, [showNote]);

  const opts: { value: AppMode; label: string }[] = [
    { value: "live", label: "PIT Live" },
    { value: "manual", label: "PIT Manual" },
    { value: "latin", label: "PIT Latin" },
    { value: "canada", label: "PIT Canada" },
  ];

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        role="radiogroup"
        aria-label="Mode"
        className={`inline-flex rounded-full p-1 text-[13px] ${dark ? "bg-white/10" : "bg-black/[0.05]"}`}
      >
        {opts.map((o) => {
          const active = mode === o.value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(o.value)}
              className={`rounded-full px-3 py-1.5 whitespace-nowrap sm:min-w-[96px] sm:px-4 font-medium transition-all duration-200 focus-visible:outline-2 focus-visible:outline-orange ${
                active
                  ? "bg-white text-ink shadow-[0_1px_4px_rgba(0,0,0,0.14)]"
                  : dark
                    ? "text-white/70 hover:text-white"
                    : "text-mute hover:text-ink"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      {showNote && mode === "live" && health && !health.live.configured && (
        <p className="text-[12.5px] text-mute">The EPO connection is not configured on this server yet.</p>
      )}
    </div>
  );
}
