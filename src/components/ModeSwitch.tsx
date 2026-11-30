"use client";

import { FlaskConical, Globe } from "lucide-react";
import { useEffect, useState } from "react";

export type DataMode = "live" | "demo";

interface Health {
  live: { configured: boolean };
  demo: { enabled: boolean };
}

/** Live / Demo switch with the server's live-configuration state. */
export function ModeSwitch({ mode, onChange }: { mode: DataMode; onChange: (m: DataMode) => void }) {
  const [health, setHealth] = useState<Health | null>(null);
  useEffect(() => {
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  const opts: { value: DataMode; label: string; Icon: typeof Globe }[] = [
    { value: "live", label: "Live", Icon: Globe },
    { value: "demo", label: "Demo", Icon: FlaskConical },
  ];
  const demoDisabled = health?.demo.enabled === false;

  return (
    <div className="flex flex-col items-center gap-1">
      <div role="radiogroup" aria-label="Data mode" className="inline-flex rounded-full border border-line bg-white p-0.5">
        {opts.map((o) => {
          const active = mode === o.value;
          const disabled = o.value === "demo" && demoDisabled;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => onChange(o.value)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-blue disabled:opacity-40 ${
                active ? (o.value === "demo" ? "bg-[#8A5A16] text-white" : "bg-navy text-white") : "text-slate-500 hover:text-navy"
              }`}
            >
              <o.Icon className="size-3" aria-hidden />
              {o.label}
            </button>
          );
        })}
      </div>
      {mode === "live" && health && !health.live.configured && (
        <p className="text-[11.5px] text-slate-400">Live data: EPO API access pending — not configured on this server</p>
      )}
    </div>
  );
}
