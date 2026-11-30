import { listDemos } from "@/lib/demo";
import type { PatentResult } from "@/lib/types";

/** Shown on every Demo-mode result. */
export function DemoBanner({ result }: { result: PatentResult }) {
  const meta = result.demo;
  return (
    <p role="note" title={meta?.note} className="border-l-[3px] border-[#C58A36] bg-[#FBF7EF] px-4 py-2.5 text-[13.5px] text-[#5C3B0C]">
      <strong className="font-semibold">Demo data.</strong>{" "}
      {meta?.kind === "register-extract"
        ? `${meta.label}, transcribed from Register printouts. Not live and not updated.`
        : "Fictional case for demonstration purposes."}
    </p>
  );
}

/** Demo catalogue on the start page (Demo mode only). */
export function DemoCatalog({ onPick }: { onPick: (number: string) => void }) {
  const demos = listDemos();
  return (
    <section aria-label="Demo patents" className="w-full">
      <div className="mb-2 border-b border-slate-300 pb-2">
        <h2 className="font-serif text-[17px] font-semibold text-navy">Demo patents</h2>
      </div>
      <ul className="divide-y divide-slate-200">
        {demos.map((d) => (
          <li key={d.number}>
            <button
              type="button"
              onClick={() => onPick(d.number)}
              className="flex w-full items-baseline gap-4 py-2.5 text-left hover:bg-[#F8FAFC] focus-visible:outline-2 focus-visible:outline-navy"
            >
              <span className="w-[118px] shrink-0 text-[14px] font-semibold text-navy tabular">{d.number}</span>
              <span className="min-w-0 flex-1 truncate text-[13px] text-slate-600">{d.label}</span>
              <span className="shrink-0 text-[11.5px] text-slate-400">
                {d.meta.kind === "register-extract" ? "Register extract" : "Fictional"}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
