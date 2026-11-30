import { formatDateTime } from "@/lib/dates";
import type { PatentResult } from "@/lib/types";

export function DataQualityNotice({ result }: { result: PatentResult }) {
  const { missing, warnings } = result.dataQuality;
  if (!missing.length && !warnings.length) return null;
  return (
    <div className="border-l-[3px] border-slate-300 py-1 pl-4 text-[13.5px] text-slate-600">
      <p className="font-medium text-slate-700">Incomplete source data</p>
      <ul className="mt-1 space-y-0.5">
        {missing.length > 0 && <li>Not available in the Register data: {missing.join(", ")}.</li>}
        {warnings.map((w, i) => (
          <li key={i}>{w}</li>
        ))}
      </ul>
    </div>
  );
}

export function ResultFooter({ result }: { result: PatentResult }) {
  const source =
    result.dataSource === "manual"
      ? "manual entry, not checked against the European Patent Register"
      : result.dataSource === "demo"
        ? "demo data, not retrieved from the EPO"
        : `European Patent Register (EPO) via Open Patent Services, retrieved ${formatDateTime(result.retrievedAt)}`;
  return <p className="border-t border-slate-200 pt-4 text-[12.5px] text-slate-500">Source: {source}.</p>;
}

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-slate-200">
      <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-x-8 gap-y-2 px-4 py-6 text-[12px] text-slate-500 sm:px-6">
        <p>
          <span className="font-semibold text-navy">PIT</span> Patent Intelligence &amp; Tracking
        </p>
        <p className="max-w-2xl">
          Procedural data from the European Patent Register (EPO). Status classifications and calculated time limits are
          prepared by PIT, are not official EPO statements and do not constitute legal advice.
        </p>
      </div>
    </footer>
  );
}
