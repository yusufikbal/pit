"use client";

import { SiteFooter } from "./DataNotices";
import { LibraryCheckPanel } from "./LibraryCheckPanel";
import { Logo } from "./Logo";
import { SessionWatcher } from "./SessionWatcher";
import { useLibrary } from "./useLibrary";

/**
 * Patent library: the drug library's possible errors, in one place. Drug pages show PIT's
 * results only; where the library and the official data differ, it is listed here.
 */
export function PatentLibraryPage() {
  const lib = useLibrary();
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <SessionWatcher />
      <header className="border-b border-black/[0.06]">
        <div className="mx-auto flex h-16 max-w-5xl items-center px-5 sm:px-8">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- PIT home */}
          <a href="/" aria-label="PIT home">
            <Logo height={26} />
          </a>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-12 sm:px-8">
        <h1 className="text-[36px] font-medium tracking-[-0.02em] text-ink">Patent library</h1>
        <p className="mt-2 max-w-3xl text-[15px] text-mute">
          Possible errors in the drug library: values that differ from the official data (EPO patent families, EMA, MRI exports) by more than one week.
          Drug pages do not show these; they show PIT&apos;s results.
        </p>
        <div className="mt-10">
          {lib.loading ? <p className="text-[14px] text-mute">Loading the library…</p> : <LibraryCheckPanel library={lib.library} />}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
