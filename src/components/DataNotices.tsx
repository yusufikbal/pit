import { signOut } from "./SessionWatcher";
import { UsageMeter } from "./UsageMeter";
import { formatDateTime } from "@/lib/dates";
import type { PatentResult } from "@/lib/types";

export function DataQualityNotice({ result }: { result: PatentResult }) {
  const { missing, warnings } = result.dataQuality;
  if (!missing.length && !warnings.length) return null;
  return (
    <div className="rounded-[4px] bg-sand px-5 py-4 text-[13.5px] text-mute">
      <p className="font-medium text-ink">Incomplete source data</p>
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
  return <p className="pt-2 text-[12.5px] text-mute">Source: {source}.</p>;
}

export function SiteFooter() {
  return (
    <footer className="bg-white">
      <div className="mx-auto max-w-6xl px-5 py-10 text-center text-[12.5px] text-mute sm:px-8">
        <p>
          <span className="font-medium text-ink">PIT</span> Patent Intelligence &amp; Tracking
          <span className="mx-3 text-black/20">|</span>Data: European Patent Register (EPO)
          <span className="mx-3 text-black/20">|</span>Not legal advice
        </p>
        <p className="mx-auto mt-2 max-w-2xl text-black/40">
          Status classifications and calculated time limits are prepared by PIT and are not official EPO statements.
        </p>
        <UsageMeter />
        <p className="mt-4 text-[12px] text-black/40">
          No EPO data at hand?{" "}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- full load: PIT reads the mode from the URL on start */}
          <a href="/?manual=1" className="font-medium text-ink/60 underline-offset-4 hover:text-ink hover:underline">
            PIT Manual
          </a>{" "}
          — enter the dates yourself and get the opposition and appeal time limits.
        </p>
        <p className="mt-2 text-[12px] text-black/40">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- full load: PIT reads the mode from the URL on start */}
          <a href="/?drug=1&library=1" className="font-medium text-ink/60 underline-offset-4 hover:text-ink hover:underline">
            Drug patent library
          </a>{" "}
          — upload or update the library Excel.
        </p>
        <p className="mt-4">
          <button
            type="button"
            onClick={() => void signOut()}
            className="text-[12.5px] font-medium text-ink/60 underline-offset-4 hover:text-ink hover:underline"
          >
            Sign out
          </button>
        </p>
      </div>
    </footer>
  );
}
