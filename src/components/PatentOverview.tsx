import { formatDate } from "@/lib/dates";
import type { PatentResult } from "@/lib/types";
import { LegalStatus } from "./LegalStatus";
import { SourceLink } from "./SourceLink";

function spacedNumber(n: string) {
  const m = /^EP(\d{7})([AB]\d)?$/.exec(n);
  return m ? `EP ${m[1]}${m[2] ? ` ${m[2]}` : ""}` : n;
}

/** Large value above a small label, as in a specification sheet. */
function Spec({ value, label, hint }: { value: string | null; label: string; hint?: string }) {
  return (
    <div className="min-w-0">
      <p className={`text-[26px] leading-tight font-medium tracking-[-0.01em] tabular ${value ? "text-ink" : "text-black/25"}`}>
        {value ?? "Not available"}
      </p>
      <p className="mt-1.5 text-[13px] text-mute">
        {label}
        {hint && value ? <span className="text-black/35"> · {hint}</span> : null}
      </p>
    </div>
  );
}

export function PatentOverview({ result }: { result: PatentResult }) {
  const p = result.patent;
  const secondary = [
    p.applicationNumber && `Application ${p.applicationNumber}`,
    p.filingDate && `Filed ${formatDate(p.filingDate)}`,
    p.priorityDate && `Priority ${formatDate(p.priorityDate)}`,
  ].filter(Boolean);

  return (
    <section aria-labelledby="overview-title">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <div className="min-w-0">
          <h1 id="overview-title" className="text-[44px] leading-[1.05] font-medium tracking-[-0.02em] text-ink tabular">
            {spacedNumber(p.publicationNumber)}
          </h1>
          <p className="mt-4 max-w-3xl text-[15px] leading-relaxed text-mute">{p.title ?? "Title not available"}</p>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-mute tabular">
            {secondary.map((x) => (
              <span key={x as string}>{x}</span>
            ))}
            {p.registerUrl && (
              <SourceLink href={p.registerUrl} className="font-medium">
                European Patent Register
              </SourceLink>
            )}
          </div>
        </div>
        <LegalStatus status={result.status} large />
      </div>
      <div className="mt-14 grid grid-cols-1 gap-x-12 gap-y-8 sm:grid-cols-3">
        <Spec value={p.proprietors.length ? p.proprietors.map((x) => x.name).join("; ") : null} label="Proprietor" />
        <Spec value={p.grantDate ? formatDate(p.grantDate) : null} label="Grant" hint="mention of grant" />
        <Spec value={p.oppositionDeadline ? formatDate(p.oppositionDeadline) : null} label="Opposition deadline" hint="calculated" />
      </div>
    </section>
  );
}
