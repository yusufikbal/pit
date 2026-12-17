"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { formatDate, formatDateTime } from "@/lib/dates";
import type { IssueSeverity, LibraryIssue, RecordCheck } from "@/lib/library/check";
import { buildCheckWorkbook, checkReportFileName } from "@/lib/library/checkReport";
import type { Library, LibraryRecord } from "@/lib/library/model";
import { FULL_CHECK_EVENT, ReportMailBox } from "./ReportMailBox";
import { OPS_ACTIVITY_EVENT } from "./UsageMeter";

type Filter = "all" | IssueSeverity;

const BADGE: Record<IssueSeverity, string> = {
  error: "bg-[#FDF4F4] text-[#A12F2F] border-[#A12F2F]/25",
  warning: "bg-[#FFF8E8] text-[#8a5a00] border-[#B7791F]/35",
};
const LABEL: Record<IssueSeverity, string> = { error: "Error", warning: "Check" };
/** Medicines shown at a time: the full list can be thousands of rows. */
const PAGE = 20;

/**
 * Library check: every record's dates against official data (EPO patent families, SPCs, EMA and
 * MRI authorisations). Lists what does not match, so errors in the library Excel can be fixed.
 */
export function LibraryCheckPanel({ library, file }: { library: Library | null; file?: { name: string; records: LibraryRecord[] } }) {
  const records = file ? file.records : (library?.records ?? []);
  const [results, setResults] = useState<RecordCheck[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const stop = useRef(false);
  // The list renders behind the progress (a long list must not slow the check or the typing).
  const listResults = useDeferredValue(results);
  const listQuery = useDeferredValue(query);
  useEffect(() => setShown(PAGE), [filter, listQuery]);

  useEffect(() => {
    // A file checked on its own: no stored results; a new file starts empty.
    if (file) {
      setResults([]);
      setLoaded(true);
      return;
    }
    if (!library) return;
    fetch("/api/library-check", { cache: "no-store" })
      .then((r) => r.json())
      .then((b: { ok: boolean; data?: { results: RecordCheck[] } | null }) => setResults(b.ok ? (b.data?.results ?? []) : []))
      .catch(() => setResults([]))
      .finally(() => setLoaded(true));
  }, [library, file]);

  const run = async (only?: string[]) => {
    const todo = only ? records.filter((r) => only.includes(r.title)) : records;
    setRunning(true);
    setDone(0);
    setFailed([]);
    stop.current = false;
    const errors: string[] = [];
    for (const r of todo) {
      if (stop.current) break;
      try {
        const res = await fetch("/api/library-check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(file ? { record: r } : { title: r.title }),
        });
        const body = (await res.json()) as { ok: true; data: RecordCheck } | { ok: false; error: { message: string } };
        if (body.ok) setResults((prev) => [...prev.filter((x) => x.title !== r.title), body.data]);
        else errors.push(`${r.title}: ${body.error.message}`);
      } catch (e) {
        errors.push(`${r.title}: ${(e as Error).message}`);
      }
      setDone((n) => n + 1);
      setFailed([...errors]);
      window.dispatchEvent(new Event(OPS_ACTIVITY_EVENT));
    }
    setRunning(false);
    // A full run that was not stopped: the e-mail box sends the report if that option is on.
    if (!only && !stop.current && !file) window.dispatchEvent(new Event(FULL_CHECK_EVENT));
  };

  const withIssues = useMemo(() => {
    const q = listQuery.trim().toLocaleLowerCase("en");
    return listResults
      .map((x) => ({ ...x, issues: x.issues.filter((i) => filter === "all" || i.severity === filter) }))
      .filter((x) => x.issues.length && (!q || x.title.toLocaleLowerCase("en").includes(q)))
      .sort((a, b) => b.issues.filter((i) => i.severity === "error").length - a.issues.filter((i) => i.severity === "error").length || a.row - b.row);
  }, [listResults, filter, listQuery]);

  const all = results.flatMap((x) => x.issues);
  const errors = all.filter((i) => i.severity === "error").length;
  const warnings = all.length - errors;
  const affected = results.filter((x) => x.issues.length).length;
  const unchecked = results.filter((x) => x.unchecked.length);
  const last = results.reduce<string | null>((m, x) => (!m || x.at > m ? x.at : m), null);
  const total = running ? done : results.length;
  const target = records.length;
  const pct = target ? Math.round((total / target) * 100) : 0;

  const excel = () => {
    const generatedAt = new Date().toISOString();
    const bytes = buildCheckWorkbook(results, {
      libraryFile: file ? `${file.name} (checked file, not published)` : (library?.meta.fileName ?? null),
      libraryUpdatedAt: file ? null : (library?.meta.updatedAt ?? null),
      libraryRecords: records.length,
      generatedAt,
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    a.download = checkReportFileName(generatedAt);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <section aria-label="Library check" className="rounded-[10px] border border-line bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-[240px] flex-1">
          <p className="text-[15px] font-medium text-ink">{file ? `Check of ${file.name}` : "Library check"}</p>
          <p className="mt-0.5 max-w-[60ch] text-[13px] text-mute">
            Compares the library&apos;s dates with official data: EPO patent families (filing date + 20 years, SPCs), EMA and MRI authorisations (SPC limit, EU
            data protection 8 years, orphan 10 years). Lists what does not match.
          </p>
        </div>
        <span className="flex gap-2">
          {running ? (
            <button type="button" onClick={() => (stop.current = true)} className="h-10 rounded-[8px] border border-line px-4 text-[14px] font-medium text-ink hover:border-ink/40">
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void run()}
              disabled={!records.length}
              className="h-10 rounded-[8px] bg-orange px-4 text-[14px] font-medium text-white hover:bg-orange-strong disabled:opacity-50"
            >
              {results.length ? "Check again" : `Check ${records.length || ""} medicines`}
            </button>
          )}
          {results.length > 0 && !running && (
            <button type="button" onClick={excel} className="h-10 rounded-[8px] border border-line px-4 text-[14px] font-medium text-ink hover:border-ink/40">
              Download Excel
            </button>
          )}
        </span>
      </div>

      {(running || results.length > 0) && (
        <div className="mt-4 border-t border-line pt-4">
          <div className="flex items-center gap-3">
            <span className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-black/[0.07]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <span className="absolute inset-y-0 left-0 rounded-full bg-orange transition-[width] duration-500" style={{ width: `${Math.min(pct, 100)}%` }} />
            </span>
            <span className="text-[13px] text-mute tabular">
              {total} / {target} checked
            </span>
            {running && <span className="size-4 animate-spin rounded-full border-2 border-orange/25 border-t-orange" aria-hidden />}
          </div>
          <p className="mt-2 text-[13.5px]">
            <span className="font-medium text-[#A12F2F]">{errors} {errors === 1 ? "error" : "errors"}</span> · <span className="font-medium text-[#8a5a00]">{warnings} to check</span> ·{" "}
            <span className="text-mute">
              in {affected} of {results.length} medicines{last && !running ? ` · last run ${formatDateTime(last)}` : ""}
            </span>
          </p>
          {unchecked.length > 0 && !running && (
            <p className="mt-1 text-[12.5px] text-mute">
              {unchecked.length} medicines were not fully checked (EPO or EMA not reachable).{" "}
              <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={() => void run(unchecked.map((x) => x.title))}>
                Check these again
              </button>
            </p>
          )}
          {failed.length > 0 && <p className="mt-1 text-[12.5px] text-[#A12F2F]">{failed.length} could not be checked: {failed.slice(0, 3).join(" · ")}</p>}

          {all.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {(["all", "error", "warning"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`h-8 rounded-full border px-3 text-[13px] font-medium ${filter === f ? "border-ink bg-ink text-white" : "border-line text-ink hover:border-ink/40"}`}
                >
                  {f === "all" ? `All (${all.length})` : f === "error" ? `Errors (${errors})` : `To check (${warnings})`}
                </button>
              ))}
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter medicines"
                aria-label="Filter medicines"
                className="h-8 min-w-[160px] flex-1 rounded-full border border-line px-3 text-[13px] outline-none focus:border-ink/40 sm:max-w-[220px]"
              />
            </div>
          )}

          {loaded && results.length > unchecked.length && !all.length && !running && (
            <p className="mt-4 rounded-[8px] bg-[#F1F8F3] px-3 py-2 text-[13.5px] text-[#256B42]">
              No differences found in the {results.length - unchecked.length} medicines fully checked.
            </p>
          )}

          <ul className="mt-3 space-y-3">
            {withIssues.slice(0, shown).map((x) => (
              <li key={x.title} className="rounded-[8px] border border-line">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-line bg-sand/60 px-3 py-2">
                  {file ? (
                    <span className="text-[14px] font-medium text-ink">{x.title}</span>
                  ) : (
                    <a href={`/?drug=${encodeURIComponent(x.title)}&rec=${encodeURIComponent(x.id)}`} className="text-[14px] font-medium text-ink underline-offset-2 hover:underline">
                      {x.title}
                    </a>
                  )}
                  <span className="text-[12px] text-mute">
                    Excel row {x.row} · checked {formatDate(x.at.slice(0, 10))}
                  </span>
                </div>
                <ul className="divide-y divide-line">
                  {x.issues.map((i, n) => (
                    <IssueRow key={n} issue={i} />
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          {withIssues.length > shown && (
            <button
              type="button"
              onClick={() => setShown((n) => n + PAGE * 2)}
              className="mt-3 h-9 w-full rounded-[8px] border border-line text-[13.5px] font-medium text-ink hover:border-ink/40"
            >
              Show more ({withIssues.length - shown} more medicines)
            </button>
          )}
        </div>
      )}
      <ReportMailBox
        report={results.length ? { checked: results.length, lastRun: last } : null}
        running={running}
        file={file ? { name: file.name, records: file.records.length, results } : undefined}
      />
    </section>
  );
}

export function IssueRow({ issue: i }: { issue: LibraryIssue }) {
  return (
    <li className="grid gap-1 px-3 py-2 text-[13px] sm:grid-cols-[88px_1fr]">
      <span>
        <span className={`inline-block rounded-full border px-2 py-0.5 text-[11.5px] font-medium ${BADGE[i.severity]}`}>{LABEL[i.severity]}</span>
      </span>
      <div className="min-w-0">
        <p className="font-medium text-ink">
          {i.region && <span className="mr-1.5 text-mute">{i.region}</span>}
          {i.field}
        </p>
        <p className="text-ink">{i.message}</p>
        <dl className="mt-1 grid grid-cols-[72px_1fr] gap-x-2 text-[12.5px]">
          <dt className="text-mute">Library</dt>
          <dd className="text-ink">{i.library}</dd>
          <dt className="text-mute">Official</dt>
          <dd className="text-ink">{i.official}</dd>
          <dt className="text-mute">Source</dt>
          <dd className="text-mute">{i.source}</dd>
        </dl>
      </div>
    </li>
  );
}
