import { computeDeadlines } from "@/lib/manual/deadlines";
import { resultToManualCase } from "@/lib/manual/fromResult";
import { todayIso } from "@/lib/dates";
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
        <DeadlinesPanel deadlines={open} compact hideFootnote />
      ) : (
        <p className="text-[15px] text-stone-700">No time limits are running.</p>
      )}
      {past.length > 0 && (
        <details className="group mt-5">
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
