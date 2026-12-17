"use client";

import { SiteFooter } from "./DataNotices";
import { FileCheckPanel } from "./FileCheckPanel";
import { LibraryCheckPanel } from "./LibraryCheckPanel";
import { Logo } from "./Logo";
import { SessionWatcher } from "./SessionWatcher";
import { useLibrary } from "./useLibrary";
import changes from "@/lib/jurisdictions/protectedListsChanges.json";
import lists from "@/lib/jurisdictions/protectedLists.json";
import { formatDate } from "@/lib/dates";

type Change = { country: string; asOf: string; url: string; rows: number; added: string[]; removed: string[]; changed: string[] };
const LIST_NAME: Record<string, string> = { CO: "Colombia · INVIMA protected entities", SV: "El Salvador · SRS data protection list" };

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
        <div className="mt-6">
          <FileCheckPanel />
        </div>

        <section className="mt-12">
          <h2 className="text-[20px] font-semibold text-ink">Official list updates</h2>
          <p className="mt-1 text-[13.5px] text-mute">Checked every week on the official sites; each new edition is compared with the previous one.</p>
          <ul className="mt-3 space-y-1 text-[13.5px]">
            {Object.entries(lists as Record<string, { asOf: string; url: string; rows: unknown[] }>).map(([cc, l]) => (
              <li key={cc}>
                <a href={l.url} target="_blank" rel="noopener" className="font-medium text-ink hover:underline">
                  {LIST_NAME[cc] ?? cc}
                </a>{" "}
                <span className="text-mute">— edition of {formatDate(l.asOf)}, {l.rows.length} entries</span>
              </li>
            ))}
          </ul>
          <ul className="mt-4 divide-y divide-line rounded-[8px] border border-line">
            {(changes as Change[]).slice(0, 20).map((c, i) => (
              <li key={i} className="px-4 py-2.5 text-[13px]">
                <span className="font-medium text-ink">{LIST_NAME[c.country] ?? c.country}</span> <span className="text-mute">· edition of {formatDate(c.asOf)} · {c.rows} entries</span>
                <span className="block text-mute">
                  {c.added.length || c.removed.length || c.changed.length
                    ? [c.added.length ? `Added: ${[...new Set(c.added)].join(", ")}` : "", c.removed.length ? `Removed: ${[...new Set(c.removed)].join(", ")}` : "", c.changed.length ? `Changed: ${[...new Set(c.changed)].join(", ")}` : ""].filter(Boolean).join(" · ")
                    : "No entries changed (first copy or same content)."}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
