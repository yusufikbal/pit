"use client";

import { Globe2, Pill } from "lucide-react";
import { useEffect, useState } from "react";

/** "live" is PIT Europe (European Patent Register). PIT Manual is reached from the page footer. */
export type AppMode = "live" | "manual" | "latin" | "canada" | "global" | "drug";

interface Health {
  live: { configured: boolean };
}

const REGION_OPTIONS: { value: AppMode; label: string }[] = [
  { value: "live", label: "PIT Europe" },
  { value: "canada", label: "PIT Canada" },
  { value: "latin", label: "PIT Latin" },
];

/** Mode switch: PIT Global (premium, first), PIT Drug, then PIT Europe / PIT Canada / PIT Latin. */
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

  const global = mode === "global";

  return (
    <div className="flex flex-col items-center gap-2">
      <div role="radiogroup" aria-label="Mode" className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
        <button
          type="button"
          role="radio"
          aria-checked={global}
          onClick={() => onChange("global")}
          className={`pit-global-pill group relative inline-flex items-center gap-1.5 rounded-full px-3 py-[7px] text-[13px] font-semibold whitespace-nowrap transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange sm:px-4 ${
            global ? "pit-global-pill--on" : ""
          }`}
        >
          <Globe2 className={`size-3.5 transition-transform duration-500 group-hover:rotate-[20deg] ${global ? "text-[#F9B27A]" : "text-[#F07F22]"}`} aria-hidden />
          PIT Global
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === "drug"}
          onClick={() => onChange("drug")}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-[6px] text-[13px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange sm:px-4 ${
            mode === "drug" ? "border-ink bg-ink text-white" : "border-black/15 bg-white text-ink hover:border-ink/40"
          }`}
        >
          <Pill className={`size-3.5 ${mode === "drug" ? "text-[#F9B27A]" : "text-[#F07F22]"}`} aria-hidden />
          PIT Drug
        </button>
        <div className={`relative z-10 inline-flex rounded-full p-1 text-[13px] ${dark ? "bg-white/10" : "bg-[#F1EFEC]"}`}>
          {REGION_OPTIONS.map((o) => {
            const active = mode === o.value;
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChange(o.value)}
                className={`rounded-full px-2.5 py-1.5 font-medium whitespace-nowrap transition-all duration-200 focus-visible:outline-2 focus-visible:outline-orange sm:min-w-[96px] sm:px-4 ${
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
      </div>
      {showNote && mode === "live" && health && !health.live.configured && (
        <p className="text-[12.5px] text-mute">The EPO connection is not configured on this server yet.</p>
      )}
    </div>
  );
}
