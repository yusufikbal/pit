import { formatDate } from "@/lib/dates";
import type { PatentResult } from "@/lib/types";
import { Field } from "./Field";
import { LegalStatus } from "./LegalStatus";
import { SourceLink } from "./SourceLink";

export function PatentOverview({ result }: { result: PatentResult }) {
  const p = result.patent;
  return (
    <section aria-labelledby="overview-title" className="rounded-lg border border-line bg-white">
      <div className="grid gap-6 px-5 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(260px,340px)]">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.12em] text-slate-400 uppercase">Patent Overview</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 id="overview-title" className="text-[26px] font-bold tracking-tight text-navy tabular">
              {p.publicationNumber}
            </h1>
            <SourceLink href={p.registerUrl} iconOnly title="Open in the European Patent Register" className="mt-1" />
          </div>
          <p className={`mt-2 text-[15px] leading-relaxed ${p.title ? "text-slate-800" : "text-slate-400"}`}>
            {p.title ?? "Title not available"}
          </p>
        </div>
        <div className="lg:border-l lg:border-line lg:pl-6">
          <p className="mb-2 text-[11.5px] font-medium tracking-wide text-slate-500">Current Procedural Status</p>
          <LegalStatus status={result.status} />
        </div>
      </div>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-5 border-t border-line px-5 py-5 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <Field label="Publication Number" value={<span className="tabular">{p.publicationNumber}</span>} />
        <Field label="Application Number" value={p.applicationNumber && <span className="tabular">{p.applicationNumber}</span>} />
        <Field
          label="Patent Proprietor"
          className="sm:col-span-2"
          value={p.proprietors.length ? p.proprietors.map((x) => x.name).join("; ") : null}
        />
        <Field label="Filing Date" value={p.filingDate && <span className="tabular">{formatDate(p.filingDate)}</span>} />
        <Field label="Priority Date" value={p.priorityDate && <span className="tabular">{formatDate(p.priorityDate)}</span>} hint="earliest" />
        <Field
          label="Grant Date"
          value={p.grantDate && <span className="tabular">{formatDate(p.grantDate)}</span>}
          hint="mention of grant"
        />
        <Field
          label="Opposition Deadline"
          value={p.oppositionDeadline && <span className="tabular">{formatDate(p.oppositionDeadline)}</span>}
          hint="calculated by PIT"
        />
      </dl>
    </section>
  );
}
