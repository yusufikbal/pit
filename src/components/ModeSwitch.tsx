"use client";

import { useEffect, useState } from "react";

export type DataMode = "live" | "demo";

interface Health {
  live: { configured: boolean };
  demo: { enabled: boolean };
}

/** Live / Demo data source switch. */
export function ModeSwitch({ mode, onChange, showNote = true }: { mode: DataMode; onChange: (m: DataMode) => void; showNote?: boolean }) {
  const [health, setHealth] = useState<Health | null>(null);
  useEffect(() => {
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  const demoDisabled = health?.demo.enabled === false;
  const opts: { value: DataMode; label: string }[] = [
    { value: "live", label: "Live data" },
    { value: "demo", label: "Demo data" },
  ];

  return (
    <div className="flex flex-col items-start gap-1.5">
      <div role="radiogroup" aria-label="Data source" className="inline-flex overflow-hidden rounded-md border border-slate-300 text-[12.5px]">
        {opts.map((o, i) => {
          const active = mode === o.value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={o.value === "demo" && demoDisabled}
              onClick={() => onChange(o.value)}
              className={`px-3 py-1 font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-navy disabled:opacity-40 ${
                i > 0 ? "border-l border-slate-300" : ""
              } ${active ? (o.value === "demo" ? "bg-[#F6EEDD] text-[#6B4510]" : "bg-navy text-white") : "bg-white text-slate-600 hover:text-navy"}`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      {showNote && mode === "live" && health && !health.live.configured && (
        <p className="text-[12px] text-slate-500">EPO API access is pending. Live searches are not available yet.</p>
      )}
    </div>
  );
}
