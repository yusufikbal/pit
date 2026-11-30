import { PencilLine } from "lucide-react";
import { computeDeadlines } from "@/lib/manual/deadlines";
import { resultToManualCase } from "@/lib/manual/fromResult";
import { todayIso } from "@/lib/dates";
import type { PatentResult } from "@/lib/types";
import { DeadlinesPanel } from "./DeadlinesPanel";
import { Section } from "./Section";

/** Time limits calculated by PIT from retrieved (Live/Demo) data. */
export function ResultDeadlines({
  result,
  onEdit,
}: {
  result: PatentResult;
  onEdit: () => void;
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
      eyebrow="Calculated"
      title="Critical Time Limits"
      actions={
        <button
          type="button"
          onClick={onEdit}
          className="inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-[13px] font-medium text-navy hover:bg-surface"
        >
          <PencilLine className="size-3.5" aria-hidden />
          Edit in manual mode
        </button>
      }
    >
      {warnings.length > 0 && (
        <ul className="mb-4 list-disc space-y-1 rounded-md border border-[#F1CFCF] bg-[#FDF4F4] py-2 pr-3 pl-7 text-[13px] text-[#8A2626]">
          {warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}
      {open.length > 0 ? (
        <DeadlinesPanel deadlines={open} compact hideFootnote />
      ) : (
        <p className="text-[15px] font-medium text-slate-700">
          No open time limits.
        </p>
      )}
      {past.length > 0 && (
        <details className="group mt-4 border-t border-line pt-3">
          <summary className="cursor-pointer list-none text-[13px] font-medium text-brand-blue hover:text-navy">
            Past time limits ({past.length}){" "}
            <span className="font-normal text-slate-500">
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
      <p className="mt-4 text-[11.5px] text-slate-400">
        Calculated by PIT (Rule 126, 131, 134 EPC; weekends included, EPO
        closing days not). Verify against the official communication.
      </p>
    </Section>
  );
}
