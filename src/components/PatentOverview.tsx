import { formatDate } from "@/lib/dates";
import type { PatentResult } from "@/lib/types";
import { LegalStatus } from "./LegalStatus";
import { SourceLink } from "./SourceLink";

function spacedNumber(n: string) {
  // EP2962690B1 → EP 2962690 B1 (as commonly written in reports)
  const m = /^EP(\d{7})([AB]\d)?$/.exec(n);
  return m ? `EP ${m[1]}${m[2] ? ` ${m[2]}` : ""}` : n;
}

export function PatentOverview({ result }: { result: PatentResult }) {
  const p = result.patent;
  const secondary = [
    p.applicationNumber && `Application ${p.applicationNumber}`,
    p.filingDate && `filed ${formatDate(p.filingDate)}`,
    p.priorityDate && `priority ${formatDate(p.priorityDate)}`,
  ].filter(Boolean);
  const facts: [string, string | null, string?][] = [
    ["Proprietor", p.proprietors.length ? p.proprietors.map((x) => x.name).join("; ") : null],
    ["Grant", p.grantDate ? formatDate(p.grantDate) : null, "mention of grant"],
    ["Opposition deadline", p.oppositionDeadline ? formatDate(p.oppositionDeadline) : null, "calculated"],
  ];

  return (
    <section aria-labelledby="overview-title" className="pb-2">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 id="overview-title" className="text-[30px] leading-tight font-semibold tracking-tight text-navy tabular">
              {spacedNumber(p.publicationNumber)}
            </h1>
            {p.registerUrl && (
              <SourceLink href={p.registerUrl} className="text-[13px]">
                European Patent Register
              </SourceLink>
            )}
          </div>
          <p
            className={`mt-3 font-serif leading-snug ${p.title ? "text-slate-800" : "text-slate-400"} ${
              p.title && p.title === p.title.toUpperCase() ? "text-[17px] tracking-[0.01em]" : "text-[20px]"
            }`}
          >
            {p.title ?? "Title not available"}
          </p>
          {secondary.length > 0 && <p className="mt-3 text-[13px] text-slate-500 tabular">{secondary.join(" · ")}</p>}
        </div>
        <div className="lg:pt-1">
          <LegalStatus status={result.status} large />
        </div>
      </div>
      <dl className="mt-7 grid grid-cols-1 gap-x-10 gap-y-4 border-t border-slate-200 pt-5 sm:grid-cols-3">
        {facts.map(([label, value, hint]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[12.5px] text-slate-500">{label}</dt>
            <dd className={`mt-1 text-[17px] leading-snug font-medium tabular ${value ? "text-navy" : "text-slate-400"}`}>
              {value ?? "Not available"}
              {value && hint && <span className="ml-2 text-[12px] font-normal text-slate-400">{hint}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

