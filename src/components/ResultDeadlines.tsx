import { computeDeadlines } from "@/lib/manual/deadlines";
import { resultToManualCase } from "@/lib/manual/fromResult";
import { formatDate, todayIso } from "@/lib/dates";
import type { PatentResult } from "@/lib/types";
import { DeadlinesPanel } from "./DeadlinesPanel";
import { Section, TextButton, type SectionTone } from "./Section";

/** Time limits calculated by PIT from retrieved (Live/Demo) data. */
export function ResultDeadlines({
  result,
  onEdit,
  number,
  tone,
}: {
  result: PatentResult;
  onEdit: () => void;
  number?: string;
  tone?: SectionTone;
}) {
  const { deadlines, warnings } = computeDeadlines(
    resultToManualCase(result),
    todayIso(),
  );
  const open = deadlines.filter(
    (d) => d.state === "upcoming" || d.state === "due-soon",
  );
  const past = deadlines.filter((d) => !open.includes(d));
  return (
    <Section
      id="deadlines"
      number={number}
      tone={tone}
      title="Time limits"
      actions={<TextButton onClick={onEdit}>Open in manual entry</TextButton>}
    >
      {warnings.length > 0 && (
        <ul className="mb-5 space-y-1 border-l-[3px] border-[#B83A3A] py-1 pl-4 text-[14px] text-[#8A2626]">
          {warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}
      {open.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {open.map((d) => {
            const soon = d.state === "due-soon";
            return (
              <article
                key={d.id}
                className="rounded-[12px] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.05),0_10px_30px_rgba(0,0,0,0.05)]"
              >
                <p className="flex items-baseline gap-2">
                  <span className={`text-[48px] leading-none font-medium tracking-[-0.03em] tabular ${soon ? "text-orange" : "text-ink"}`}>
                    {d.daysRemaining}
                  </span>
                  <span className="text-[14px] text-mute">{d.daysRemaining === 1 ? "day left" : "days left"}</span>
                </p>
                <p className="mt-5 text-[16px] font-medium text-ink">{d.label}</p>
                <p className="mt-1 text-[14px] text-ink/80 tabular">Due {formatDate(d.dueDate)}</p>
                <p className="mt-3 text-[12.5px] text-mute">{d.legalBasis}</p>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="flex items-center gap-4 rounded-[12px] bg-white px-6 py-5 shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
          <span className="flex size-9 items-center justify-center rounded-full bg-[#2E7D4F]/10 text-[18px] text-[#256B42]" aria-hidden>
            ✓
          </span>
          <div>
            <p className="text-[16px] font-medium text-ink">No time limits are running</p>
            <p className="text-[13.5px] text-mute">All calculated time limits for this file have passed.</p>
          </div>
        </div>
      )}
      {past.length > 0 && (
        <details className="group mt-6">
          <summary className="cursor-pointer list-none text-[13px] font-medium text-brand-blue hover:text-navy">
            Earlier time limits ({past.length}){" "}
            <span className="font-normal text-stone-500">
              · {past.filter((d) => d.state === "met").length} met
              {past.some((d) => d.state === "late")
                ? ` · ${past.filter((d) => d.state === "late").length} after the time limit`
                : ""}
            </span>
          </summary>
          <div className="mt-3">
            <DeadlinesPanel deadlines={past} compact hideFootnote />
          </div>
        </details>
      )}
      <p className="mt-5 text-[12.5px] text-stone-500">
        Calculated under Rules 126, 131 and 134 EPC. Weekends are taken into account, EPO closing days are not. Please
        check each time limit against the official communication.
      </p>
    </Section>
  );
}
