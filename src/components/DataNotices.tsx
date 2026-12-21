"use client";

import type { ReactNode } from "react";
import { signOut } from "./SessionWatcher";
import { formatDateTime } from "@/lib/dates";
import type { PatentResult } from "@/lib/types";

export function DataQualityNotice({ result }: { result: PatentResult }) {
  const { missing, warnings } = result.dataQuality;
  if (!missing.length && !warnings.length) return null;
  return (
    <div className="rounded-[4px] bg-sand px-5 py-4 text-[13.5px] text-mute">
      <p className="font-medium text-ink">Incomplete source data</p>
      <ul className="mt-1 space-y-0.5">
        {missing.length > 0 && <li>Not in the Register data: {missing.join(", ")}.</li>}
        {warnings.map((w, i) => (
          <li key={i}>{w}</li>
        ))}
      </ul>
    </div>
  );
}

/** One line under a result: where the data comes from, with a link to the Sources page. */
export function SourceLine({ children }: { children: ReactNode }) {
  return (
    <p className="text-[12.5px] text-mute">
      Source: {children} ·{" "}
      <a href="/sources" target="_blank" rel="noopener" className="underline-offset-4 hover:text-ink hover:underline">
        Sources
      </a>
    </p>
  );
}

export function ResultFooter({ result }: { result: PatentResult }) {
  const source =
    result.dataSource === "manual"
      ? "manual entry (not checked against the Register)"
      : result.dataSource === "demo"
        ? "demo data"
        : `European Patent Register (EPO) · ${formatDateTime(result.retrievedAt)}`;
  return <SourceLine>{source}</SourceLine>;
}

const footLink = "text-ink/60 underline-offset-4 hover:text-ink hover:underline";

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-white">
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-5 py-8 text-[12.5px] text-mute sm:px-8">
        <nav className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2" aria-label="Footer">
          <span>
            <span className="font-semibold text-ink">PIT</span> Patent Intelligence &amp; Tracking
          </span>
          <a href="/sources" className={footLink}>
            Sources
          </a>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- full load: PIT reads the mode from the URL on start */}
          <a href="/?manual=1" className={footLink}>
            PIT Manual
          </a>
          <a href="/batch" className={footLink}>
            Batch lookup
          </a>
          <a href="/library" className={footLink}>
            Patent library
          </a>
          <a href="/uploads" className={footLink}>
            Uploads
          </a>
          <button type="button" onClick={() => void signOut()} className={footLink}>
            Sign out
          </button>
        </nav>
        <p className="text-[12px] text-black/40">
          PIT Search Engine · Not legal advice ·{" "}
          <a href="/status" className={footLink}>
            System status
          </a>{" "}
          ·{" "}
          <a href="/admin/coverage" className={footLink}>
            Data coverage
          </a>{" "}
          ·{" "}
          <a href="/admin/sources" className={footLink}>
            Data sources
          </a>
        </p>
      </div>
    </footer>
  );
}
