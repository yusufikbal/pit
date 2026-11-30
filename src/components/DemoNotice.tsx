import { FlaskConical } from "lucide-react";
import { listDemos } from "@/lib/demo";
import type { PatentResult } from "@/lib/types";

/** Shown on every Demo-mode result. */
export function DemoBanner({ result }: { result: PatentResult }) {
  const meta = result.demo;
  return (
    <div role="note" className="flex items-start gap-2.5 rounded-md border border-[#EEDCC0] bg-[#FCF8F1] px-4 py-3 text-[13px] text-[#6B4510]">
      <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>
        <p>
          <strong className="font-semibold">Demo mode — {meta?.label ?? "demo data"}.</strong>{" "}
          {meta?.note ?? "Not retrieved from the EPO."}
        </p>
        <p className="mt-0.5 text-[12px] text-[#8A5A16]">Switch to Live mode to query the European Patent Register.</p>
      </div>
    </div>
  );
}

/** Demo catalogue on the start page (Demo mode only). */
export function DemoCatalog({ onPick }: { onPick: (number: string) => void }) {
  const demos = listDemos();
  return (
    <section aria-label="Demo patents" className="w-full">
      <h2 className="mb-1.5 px-1 text-[11px] font-semibold tracking-[0.12em] text-[#8A5A16] uppercase">Demo patents</h2>
      <ul className="divide-y divide-line overflow-hidden rounded-lg border border-[#EEDCC0] bg-white">
        {demos.map((d) => (
          <li key={d.number}>
            <button
              type="button"
              onClick={() => onPick(d.number)}
              className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-[#FCF8F1] focus-visible:outline-2 focus-visible:outline-brand-blue"
            >
              <span className="w-[92px] shrink-0 text-[13px] font-semibold text-navy tabular">{d.number}</span>
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-slate-600">{d.label}</span>
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide uppercase ${
                  d.meta.kind === "register-extract" ? "bg-[#F3F7FC] text-[#2F5F9E]" : "bg-[#F1F5F9] text-slate-500"
                }`}
              >
                {d.meta.kind === "register-extract" ? "Register extract" : "Fictional"}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
