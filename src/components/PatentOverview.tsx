import { formatDate } from "@/lib/dates";
import type { PatentResult } from "@/lib/types";
import { LegalStatus } from "./LegalStatus";

function spacedNumber(n: string) {
  const m = /^EP(\d{7})([AB]\d)?$/.exec(n);
  return m ? `EP ${m[1]}${m[2] ? ` ${m[2]}` : ""}` : n;
}

/** Large value above a small label, on the dark overview band. */
function Spec({ value, label, hint }: { value: string | null; label: string; hint?: string }) {
  return (
    <div className="min-w-0 border-t border-white/15 pt-4">
      <p className={`text-[26px] leading-tight font-medium tracking-[-0.01em] tabular ${value ? "text-white" : "text-white/30"}`}>
        {value ?? "Not available"}
      </p>
      <p className="mt-1.5 text-[13px] text-white/55">
        {label}
        {hint && value ? <span className="text-white/35"> · {hint}</span> : null}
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
  ].filter(Boolean) as string[];

  return (
    <section aria-labelledby="overview-title" className="pit-rise">
      <p className="flex items-center gap-3 text-[13px] font-medium tracking-[0.08em] text-orange uppercase">
        <span className="h-px w-8 bg-orange" aria-hidden />
        European patent
      </p>
      <div className="mt-5 grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="min-w-0">
          <h1 id="overview-title" className="text-[52px] leading-[1.02] font-medium tracking-[-0.025em] text-white tabular sm:text-[64px]">
            {spacedNumber(p.publicationNumber)}
          </h1>
          <p className="mt-5 max-w-3xl text-[15px] leading-relaxed text-white/65">{p.title ?? "Title not available"}</p>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[13px] text-white/50 tabular">
            {secondary.map((x) => (
              <span key={x}>{x}</span>
            ))}
            {p.registerUrl && (
              <a
                href={p.registerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-white/80 underline decoration-orange decoration-2 underline-offset-[5px] hover:text-white"
              >
                European Patent Register ↗
              </a>
            )}
          </div>
        </div>
        <LegalStatus status={result.status} large dark />
      </div>
      <div className="mt-14 grid grid-cols-1 gap-x-10 gap-y-6 sm:grid-cols-3">
        <Spec value={p.proprietors.length ? p.proprietors.map((x) => x.name).join("; ") : null} label="Proprietor" />
        <Spec value={p.grantDate ? formatDate(p.grantDate) : "Not granted"} label="Grant" hint={p.grantDate ? "mention of grant" : undefined} />
        <Spec
          value={p.oppositionDeadline ? formatDate(p.oppositionDeadline) : p.grantDate ? null : "Not applicable"}
          label="Opposition deadline"
          hint={p.oppositionDeadline ? "calculated" : undefined}
        />
      </div>
    </section>
  );
}
