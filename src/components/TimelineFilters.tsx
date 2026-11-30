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
    <div role="radiogroup" aria-label="Timeline view" className="inline-flex overflow-hidden rounded-md border border-stone-300">
      {opts.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={mode === o.value}
          onClick={() => onChange(o.value)}
          className={`px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-navy ${
            o.value === "all" ? "border-l border-stone-300 " : ""}${mode === o.value ? "bg-navy text-white" : "bg-white text-stone-600 hover:text-navy"
          }`}
        >
          {o.label}
          <span className={`ml-1.5 tabular text-[12px] ${mode === o.value ? "text-white/70" : "text-stone-400"}`}>{o.count}</span>
        </button>
      ))}
    </div>
  );
}
