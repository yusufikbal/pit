import { FlaskConical, Info } from "lucide-react";
import { formatDateTime } from "@/lib/dates";
import type { PatentResult } from "@/lib/types";

export function MockBanner() {
  return (
    <div role="note" className="flex items-start gap-2.5 rounded-md border border-[#F1CFCF] bg-[#FDF4F4] px-4 py-3 text-[13px] text-[#8A2626]">
      <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>
        <strong className="font-semibold">Mock data.</strong> This result is fictional development data and was not
        retrieved from the EPO. Mock mode is disabled in production.
      </p>
    </div>
  );
}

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
  return (
    <footer className="space-y-1 border-t border-line pt-5 pb-10 text-[12px] text-slate-500">
      <p>
        {result.dataSource === "manual"
          ? `Data source: manual entry — not verified against the European Patent Register · Calculated ${formatDateTime(result.retrievedAt)}`
          : `Data source: ${result.dataSource === "mock" ? "mock data (fictional)" : "European Patent Register (EPO), via EPO Open Patent Services"} · Retrieved ${formatDateTime(result.retrievedAt)}`}
      </p>
      <p>
        Procedural status classifications, calculated dates and colour coding are derived by PIT and are not official EPO
        statements. PIT covers EPO opposition and appeal proceedings only — not national validity, national courts or the UPC.
      </p>
    </footer>
  );
}
