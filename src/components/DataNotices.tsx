import { formatDateTime } from "@/lib/dates";
import type { PatentResult } from "@/lib/types";

export function DataQualityNotice({ result }: { result: PatentResult }) {
  const { missing, warnings } = result.dataQuality;
  if (!missing.length && !warnings.length) return null;
  return (
    <div className="border-l-[3px] border-stone-300 py-1 pl-4 text-[13.5px] text-stone-600">
      <p className="font-medium text-stone-700">Incomplete source data</p>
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
  return <p className="border-t border-line pt-4 text-[12.5px] text-stone-500">Source: {source}.</p>;
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-ink text-white/70">
      <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-x-8 gap-y-3 px-4 py-8 text-[12.5px] sm:px-6">
        <p>
          <span className="font-semibold text-white">PIT</span>
          <span className="mx-2 text-orange">·</span>Patent Intelligence &amp; Tracking
        </p>
        <p className="max-w-2xl">
          Procedural data from the European Patent Register (EPO). Status classifications and calculated time limits are
          prepared by PIT, are not official EPO statements and do not constitute legal advice.
        </p>
      </div>
    </footer>
  );
}
