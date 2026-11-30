"use client";

export type TimelineMode = "key" | "all";

export function TimelineFilters({
  mode,
  onChange,
  counts,
}: {
  mode: TimelineMode;
  onChange: (m: TimelineMode) => void;
  counts: { key: number; all: number };
}) {
  const opts: { value: TimelineMode; label: string; count: number }[] = [
    { value: "key", label: "Key events", count: counts.key },
    { value: "all", label: "All events", count: counts.all },
  ];
  return (
    <div role="radiogroup" aria-label="Timeline view" className="inline-flex rounded-[6px] bg-white p-[3px] shadow-[inset_0_0_0_1px_#e5e5e5]">
      {opts.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={mode === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-[4px] px-3.5 py-1.5 text-[13px] font-medium transition-all focus-visible:outline-2 focus-visible:outline-orange ${
            mode === o.value ? "bg-ink text-white" : "text-mute hover:text-ink"
          }`}
        >
          {o.label}
          <span className={`ml-1.5 tabular ${mode === o.value ? "text-white/60" : "text-black/30"}`}>{o.count}</span>
        </button>
      ))}
    </div>
  );
}
