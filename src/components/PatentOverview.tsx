import { formatDate } from "@/lib/dates";
import type { PatentResult } from "@/lib/types";
import { LegalStatus } from "./LegalStatus";
import { SourceLink } from "./SourceLink";

function KeyFact({ label, value, hint }: { label: string; value: string | null; hint?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[12px] font-medium text-slate-500">{label}</p>
      <p className={`mt-0.5 text-[18px] leading-snug font-semibold tabular ${value ? "text-navy" : "text-slate-300"}`}>
        {value ?? "Not available"}
      </p>
      {hint && value && <p className="text-[11.5px] text-slate-400">{hint}</p>}
    </div>
  );
}

export function PatentOverview({ result }: { result: PatentResult }) {
  const p = result.patent;
  const secondary = [
    p.applicationNumber && `Application ${p.applicationNumber}`,
    p.filingDate && `filed ${formatDate(p.filingDate)}`,
    p.priorityDate && `priority ${formatDate(p.priorityDate)}`,
  ].filter(Boolean);

  return (
    <section aria-labelledby="overview-title" className="rounded-lg border border-line bg-white">
      <div className="flex flex-col gap-5 px-5 pt-6 pb-5 sm:px-7 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 lg:max-w-[62%]">
          <div className="flex flex-wrap items-center gap-2">
            <h1 id="overview-title" className="text-[30px] leading-tight font-bold tracking-tight text-navy tabular">
              {p.publicationNumber}
            </h1>
            <SourceLink href={p.registerUrl} iconOnly title="Open in the European Patent Register" className="mt-1" />
          </div>
          <p className={`mt-2 text-[15.5px] leading-relaxed ${p.title ? "text-slate-700" : "text-slate-400"}`}>
            {p.title ?? "Title not available"}
          </p>
          {secondary.length > 0 && <p className="mt-2 text-[12.5px] text-slate-400 tabular">{secondary.join(" · ")}</p>}
        </div>
        <div className="lg:min-w-[280px] lg:text-right">
          <LegalStatus status={result.status} large />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-x-8 gap-y-4 border-t border-line px-5 py-5 sm:grid-cols-3 sm:px-7">
        <KeyFact label="Patent Proprietor" value={p.proprietors.length ? p.proprietors.map((x) => x.name).join("; ") : null} />
        <KeyFact label="Grant Date" value={p.grantDate ? formatDate(p.grantDate) : null} hint="Mention of grant" />
        <KeyFact
          label="Opposition Deadline"
          value={p.oppositionDeadline ? formatDate(p.oppositionDeadline) : null}
          hint="9 months from grant · calculated"
        />
      </div>
    </section>
  );
}
