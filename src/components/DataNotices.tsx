import { Info } from "lucide-react";
import { formatDateTime } from "@/lib/dates";
import type { PatentResult } from "@/lib/types";

export function DataQualityNotice({ result }: { result: PatentResult }) {
  const { missing, warnings } = result.dataQuality;
  if (!missing.length && !warnings.length) return null;
  return (
    <details className="group rounded-md border border-line bg-[#F8FAFC] px-4 py-3 text-[13px] text-slate-600">
      <summary className="flex cursor-pointer list-none items-center gap-2">
        <Info className="size-4 shrink-0 text-slate-400" aria-hidden />
        <span>
          <span className="font-medium text-slate-700">Incomplete source data.</span>{" "}
          {missing.length > 0 && `${missing.length} field${missing.length === 1 ? "" : "s"} not available. `}
          {warnings.length > 0 && `${warnings.length} note${warnings.length === 1 ? "" : "s"} on data coverage.`}
        </span>
        <span className="ml-auto text-[12px] text-slate-400 group-open:hidden">Show</span>
        <span className="ml-auto hidden text-[12px] text-slate-400 group-open:inline">Hide</span>
      </summary>
      <ul className="mt-2 list-disc space-y-1 pl-6">
        {missing.length > 0 && <li>Not available in the Register data: {missing.join(", ")}.</li>}
        {warnings.map((w, i) => (
          <li key={i}>{w}</li>
        ))}
      </ul>
    </details>
  );
}

export function ResultFooter({ result }: { result: PatentResult }) {
  const source =
    result.dataSource === "manual"
      ? "Manual entry — not verified against the European Patent Register"
      : result.dataSource === "demo"
        ? "Demo data — not retrieved from the EPO"
        : `European Patent Register (EPO) via OPS · retrieved ${formatDateTime(result.retrievedAt)}`;
  return (
    <footer className="border-t border-line pt-4 pb-10 text-[12px] text-slate-400">
      Source: {source}. Status, calculated dates and colours are PIT classifications, not official EPO statements.
    </footer>
  );
}
