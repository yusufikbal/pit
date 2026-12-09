"use client";

import { Globe2, Pill } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { inPage } from "./links";

/** "live" is PIT Europe (European Patent Register). PIT Manual is reached from the page footer. */
export type AppMode = "live" | "manual" | "latin" | "canada" | "us" | "global" | "drug";

interface Health {
  live: { configured: boolean };
}

const REGION_OPTIONS: { value: AppMode; label: string }[] = [
  { value: "live", label: "PIT Europe" },
  { value: "us", label: "PIT US" },
  { value: "canada", label: "PIT Canada" },
  { value: "latin", label: "PIT Latin" },
];

/** Mode switch: PIT Drug, Global Patent Search, then PIT Europe / US / Canada / Latin. */
export function ModeSwitch({
  mode,
  onChange,
  showNote = true,
  dark = false,
  hrefs,
}: {
  mode: AppMode;
  onChange: (m: AppMode) => void;
  showNote?: boolean;
  dark?: boolean;
  /** Addresses of the same patent in the other modes: the options become links (new tab on Ctrl/Cmd-click). */
  hrefs?: Partial<Record<AppMode, string>>;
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
        <Opt
          on={mode === "drug"}
          href={hrefs?.drug}
          go={() => onChange("drug")}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-[6px] text-[13px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange sm:px-4 ${
            mode === "drug" ? "border-ink bg-ink text-white" : "border-black/15 bg-white text-ink hover:border-ink/40"
          }`}
        >
          <Pill className={`size-3.5 ${mode === "drug" ? "text-[#F9B27A]" : "text-[#F07F22]"}`} aria-hidden />
          PIT Drug
        </Opt>
        <Opt
          on={global}
          href={hrefs?.global}
          go={() => onChange("global")}
          className={`pit-global-pill group relative inline-flex items-center gap-1.5 rounded-full px-3 py-[7px] text-[13px] font-semibold whitespace-nowrap transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange sm:px-4 ${
            global ? "pit-global-pill--on" : ""
          }`}
        >
          <Globe2 className={`size-3.5 transition-transform duration-500 group-hover:rotate-[20deg] ${global ? "text-[#F9B27A]" : "text-[#F07F22]"}`} aria-hidden />
          Global Patent Search
        </Opt>
        <div className={`relative z-10 inline-flex rounded-full p-1 text-[13px] ${dark ? "bg-white/10" : "bg-[#F1EFEC]"}`}>
          {REGION_OPTIONS.map((o) => {
            const active = mode === o.value;
            return (
              <Opt
                key={o.value}
                on={active}
                href={hrefs?.[o.value]}
                go={() => onChange(o.value)}
                className={`rounded-full px-2.5 py-1.5 font-medium whitespace-nowrap transition-all duration-200 focus-visible:outline-2 focus-visible:outline-orange sm:min-w-[84px] sm:px-3.5 ${
                  active
                    ? "bg-white text-ink shadow-[0_1px_4px_rgba(0,0,0,0.14)]"
                    : dark
                      ? "text-white/70 hover:text-white"
                      : "text-mute hover:text-ink"
                }`}
              >
                {o.label}
              </Opt>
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

/** One option: a link when it has an address, otherwise a button. */
function Opt({ on, href, go, className, children }: { on: boolean; href?: string; go: () => void; className: string; children: ReactNode }) {
  if (href && !on)
    return (
      <a href={href} onClick={inPage(go)} role="radio" aria-checked={false} className={`${className} text-center`}>
        {children}
      </a>
    );
  return (
    <button type="button" role="radio" aria-checked={on} onClick={go} className={className}>
      {children}
    </button>
  );
}
