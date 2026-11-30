import { listDemos } from "@/lib/demo";
import type { PatentResult } from "@/lib/types";

/** Shown on every Demo-mode result. */
export function DemoBanner({ result }: { result: PatentResult }) {
  const meta = result.demo;
  return (
    <p role="note" title={meta?.note} className="bg-sand px-5 py-2 text-center text-[13px] text-mute">
      <span className="font-medium text-ink">Demo data</span>
      <span className="mx-2 text-black/25">|</span>
      {meta?.kind === "register-extract"
        ? `${meta.label}, transcribed from Register printouts. Not live.`
        : "Fictional case for demonstration."}
    </p>
  );
}

/** Demo catalogue on the start page (Demo mode only). */
export function DemoCatalog({ onPick }: { onPick: (number: string) => void }) {
  const demos = listDemos();
  return (
    <section aria-label="Demo patents" className="w-full">
      <div className="mb-3">
        <h2 className="text-[13px] font-medium tracking-[0.02em] text-mute">Demo patents</h2>
      </div>
      <ul className="divide-y divide-line border-y border-line">
        {demos.map((d) => (
          <li key={d.number}>
            <button
              type="button"
              onClick={() => onPick(d.number)}
              className="flex w-full items-baseline gap-4 px-2 py-3 text-left transition-colors hover:bg-sand focus-visible:outline-2 focus-visible:outline-navy"
            >
              <span className="w-[118px] shrink-0 text-[14.5px] font-medium text-ink tabular">{d.number}</span>
              <span className="min-w-0 flex-1 truncate text-[13px] text-stone-600">{d.label}</span>
              <span className="shrink-0 text-[11.5px] text-stone-400">
                {d.meta.kind === "register-extract" ? "Register extract" : "Fictional"}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
