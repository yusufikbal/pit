import { PencilLine } from "lucide-react";
import { computeDeadlines } from "@/lib/manual/deadlines";
import { resultToManualCase } from "@/lib/manual/fromResult";
import { todayIso } from "@/lib/dates";
import type { PatentResult } from "@/lib/types";
import { DeadlinesPanel } from "./DeadlinesPanel";
import { Section } from "./Section";

/** Time limits calculated by PIT from retrieved (Live/Demo) data. */
export function ResultDeadlines({ result, onEdit }: { result: PatentResult; onEdit: () => void }) {
  const { deadlines, warnings } = computeDeadlines(resultToManualCase(result), todayIso());
  return (
    <Section
      id="deadlines"
      eyebrow="Calculated by PIT"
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
        <ul className="mb-3 list-disc space-y-1 rounded-md border border-[#F1CFCF] bg-[#FDF4F4] py-2 pr-3 pl-7 text-[12.5px] text-[#8A2626]">
          {warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}
      <p className="mb-3 text-[12.5px] text-slate-500">
        Calculated from the dates in the {result.dataSource === "demo" ? "demo data" : "Register data"}. Where the
        Register gives a dispatch date, notification is derived from it (Rule 126(2)/127(2) EPC).
      </p>
      <DeadlinesPanel deadlines={deadlines} />
    </Section>
  );
}
