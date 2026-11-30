"use client";

import { useEffect, useState } from "react";

export type DataMode = "live" | "demo";

interface Health {
  live: { configured: boolean };
  demo: { enabled: boolean };
}

/** Live / Demo data source switch (segmented control). */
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
    { value: "live", label: "Live" },
    { value: "demo", label: "Demo" },
  ];

  return (
    <div className="flex flex-col items-center gap-2">
      <div role="radiogroup" aria-label="Data source" className="inline-flex rounded-[6px] bg-sand p-[3px] text-[13px]">
        {opts.map((o) => {
          const active = mode === o.value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={o.value === "demo" && demoDisabled}
              onClick={() => onChange(o.value)}
              className={`min-w-[64px] rounded-[4px] px-3 py-1 font-medium transition-all focus-visible:outline-2 focus-visible:outline-orange disabled:opacity-40 ${
                active ? "bg-white text-ink shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : "text-mute hover:text-ink"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      {showNote && mode === "live" && health && !health.live.configured && (
        <p className="text-[12.5px] text-mute">EPO API access is pending. Live searches are not available yet.</p>
      )}
    </div>
  );
}
