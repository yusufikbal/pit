"use client";

import { Pill } from "lucide-react";
import { useMemo, useState } from "react";
import { formatDate, todayIso } from "@/lib/dates";
import type { LibraryPatent, LibraryRecord, ProtectionValue, Region } from "@/lib/library/model";
import { searchLibrary, type MatchKind, type SearchHit } from "@/lib/library/search";
import { patentEnd, patentTrLabel, protectionState, regionSummary } from "@/lib/library/status";
import { LibraryPanel } from "./LibraryPanel";
import { useLibrary } from "./useLibrary";

export type DrugRegion = "ALL" | Region;

const GROUP: Record<MatchKind, string> = {
  exact: "Exact match",
  combination: "Combinations",
  component: "Single ingredients",
  patent: "Patent number",
  text: "Title or notes",
};

/** PIT Drug Search: active ingredient or combination → the library's TR / EU protection and patents. */
export function DrugMode({
  query,
  region,
  onRegion,
  onOpenEp,
  openLibrary = false,
}: {
  query: string;
  /** Open the library panel (upload / update the Excel). */
  openLibrary?: boolean;
  region: DrugRegion;
  onRegion: (r: DrugRegion) => void;
  onOpenEp: (ep: string) => void;
}) {
  const lib = useLibrary();
  const [showPanel, setShowPanel] = useState(openLibrary || !query);
  const today = todayIso();
  const hits = useMemo(() => (lib.library && query ? searchLibrary(lib.library.records, query) : []), [lib.library, query]);
  const groups = useMemo(() => {
    const g = new Map<MatchKind, SearchHit[]>();
    for (const h of hits) g.set(h.kind, [...(g.get(h.kind) ?? []), h]);
    return [...g.entries()];
  }, [hits]);
  const noLibrary = !lib.loading && !lib.library;

  return (
    <div>
      <section className="relative isolate overflow-hidden bg-ink text-white">
        <div className="pointer-events-none absolute -top-40 -right-40 -z-10 size-[520px] rounded-full bg-orange/20 blur-[120px]" aria-hidden />
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-6 px-5 pt-12 pb-10 sm:px-8">
          <div className="pit-rise">
            <p className="flex items-center gap-2 text-[13px] font-medium tracking-[0.08em] text-orange uppercase">
              <Pill className="size-4" aria-hidden />
              PIT Drug Search
            </p>
            <h1 className="mt-4 text-[40px] leading-[1.05] font-medium tracking-[-0.02em]">{query || "Drug patent library"}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <RegionSwitch value={region} onChange={onRegion} />
            <button
              type="button"
              onClick={() => setShowPanel((x) => !x)}
              aria-expanded={showPanel || noLibrary}
              className="h-9 rounded-full border border-white/20 px-4 text-[13px] font-medium text-white/85 hover:border-white/50 hover:text-white"
            >
              Library
            </button>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
        {(showPanel || noLibrary) && (
          <div className="mb-10">
            <LibraryPanel
              meta={lib.library?.meta ?? null}
              storageReady={!!lib.storage}
              storageProblem={lib.storageProblem}
              checking={lib.loading}
              onPublished={() => {
                setShowPanel(true);
                void lib.reload();
              }}
            />
          </div>
        )}

        {lib.loading && <p className="text-[14px] text-mute">Loading the library…</p>}
        {lib.error && <p className="text-[14px] text-[#A12F2F]">{lib.error}</p>}

        {lib.library && query && (
          <>
            <p className="text-[14px] text-mute">
              {hits.length ? `${hits.length} record${hits.length === 1 ? "" : "s"}` : `No record for "${query}" in the library.`}
            </p>
            {groups.map(([kind, list]) => (
              <section key={kind} className="mt-8">
                <h2 className="text-[12px] font-semibold tracking-[0.16em] text-mute uppercase">{GROUP[kind]}</h2>
                <div className="mt-3 space-y-5">
                  {list.map((h) => (
                    <RecordCard key={h.record.id} hit={h} region={region} today={today} onOpenEp={onOpenEp} />
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
        {lib.library && !query && <p className="text-[14px] text-mute">Enter an active ingredient or combination in the search field.</p>}
      </div>
    </div>
  );
}

export function RegionSwitch({ value, onChange, light = false }: { value: DrugRegion; onChange: (r: DrugRegion) => void; light?: boolean }) {
  const opts: { v: DrugRegion; label: string }[] = [
    { v: "ALL", label: "Global" },
    { v: "TR", label: "TR" },
    { v: "EU", label: "EU" },
  ];
  return (
    <div
      role="radiogroup"
      aria-label="Region"
      className={`relative z-10 inline-flex rounded-full p-1 text-[13px] ${light ? "bg-[#F1EFEC]" : "bg-white/10"}`}
    >
      {opts.map((o) => {
        const on = o.v === value;
        return (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.v)}
            className={`min-w-[64px] rounded-full px-3.5 py-1.5 font-medium transition-colors ${
              on ? "bg-white text-ink shadow-[0_1px_4px_rgba(0,0,0,0.14)]" : light ? "text-mute hover:text-ink" : "text-white/70 hover:text-white"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const STATE_STYLE: Record<string, { text: string; color: string }> = {
  active: { text: "", color: "#B8540B" },
  ended: { text: "ended", color: "#8A8580" },
  expired: { text: "Expired", color: "#8A8580" },
  invalid: { text: "Invalid", color: "#8A8580" },
  na: { text: "N/A", color: "#A8A29E" },
  empty: { text: "—", color: "#A8A29E" },
  other: { text: "", color: "#5E5A55" },
};

function Protection({ v, today }: { v: ProtectionValue; today: string }) {
  const st = protectionState(v, today);
  const style = STATE_STYLE[st];
  const label = v.kind === "date" && v.date ? formatDate(v.date) : st === "other" ? v.raw : style.text;
  return (
    <span className="tabular" style={{ color: style.color }}>
      <span className={st === "active" ? "font-semibold" : ""}>{label}</span>
      {st === "ended" && <span className="ml-1.5 text-[12px]">ended</span>}
      {v.note && <span className="ml-1.5 text-[12px] text-mute">({v.note})</span>}
      {v.marked && <span className="ml-0.5 text-mute">*</span>}
    </span>
  );
}

function RecordCard({ hit, region, today, onOpenEp }: { hit: SearchHit; region: DrugRegion; today: string; onOpenEp: (ep: string) => void }) {
  const r: LibraryRecord = hit.record;
  const [showText, setShowText] = useState(false);
  const regions: Region[] = region === "ALL" ? ["TR", "EU"] : [region];
  const patents = hit.kind === "patent" && hit.patents ? hit.patents : r.patents;

  return (
    <article className="overflow-hidden rounded-[10px] border border-line bg-white">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 px-5 pt-5 sm:px-6">
        <h3 className="text-[20px] font-medium tracking-[-0.01em] text-ink">{r.title}</h3>
        <p className="flex flex-wrap items-center gap-2 text-[12.5px] text-mute">
          {r.reportTypes.map((t) => (
            <span key={t} className="rounded-full bg-black/[0.05] px-2.5 py-0.5 font-medium text-ink/75">
              {t}
            </span>
          ))}
          {r.reportDate && <span className="tabular">{formatDate(r.reportDate)}</span>}
        </p>
      </header>

      {/* Protection per region */}
      <div className="mt-4 overflow-x-auto px-5 sm:px-6">
        <table className="w-full min-w-[460px] text-left text-[14px]">
          <thead>
            <tr className="text-[11.5px] font-semibold tracking-[0.12em] text-mute uppercase">
              <th className="w-16 pb-2 font-semibold"></th>
              <th className="pb-2 font-semibold">Molecule patent</th>
              <th className="pb-2 font-semibold">Data protection</th>
              <th className="pb-2 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody>
            {regions.map((rg) => {
              const v = rg === "TR" ? r.tr : r.eu;
              const sum = regionSummary(r, rg, today);
              return (
                <tr key={rg} className="border-t border-line">
                  <td className="py-2.5 font-semibold text-ink">{rg}</td>
                  <td className="py-2.5">
                    <Protection v={v.molecule} today={today} />
                  </td>
                  <td className="py-2.5">
                    <Protection v={v.dataProtection} today={today} />
                  </td>
                  <td className="py-2.5">
                    {sum.until ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#B8540B]">
                        <span className="size-2 rounded-full bg-[#F07F22]" aria-hidden />
                        Until {formatDate(sum.until)}
                      </span>
                    ) : sum.none ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#256B42]">
                        <span className="size-2 rounded-full bg-[#2E7D4F]" aria-hidden />
                        Not running
                      </span>
                    ) : (
                      <span className="text-mute">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {r.earliestLaunch.kind !== "empty" && (
          <p className="mt-2 text-[13.5px] text-ink">
            <span className="text-mute">Earliest launch date: </span>
            <Protection v={r.earliestLaunch} today={today} />
          </p>
        )}
      </div>

      {patents.length > 0 && (
        <div className="mt-5 overflow-x-auto border-t border-line px-5 pt-4 sm:px-6">
          <table className="w-full min-w-[640px] text-left text-[13.5px]">
            <thead>
              <tr className="text-[11.5px] font-semibold tracking-[0.12em] text-mute uppercase">
                <th className="pb-2 font-semibold">Patent</th>
                {region !== "EU" && <th className="pb-2 font-semibold">TR</th>}
                <th className="pb-2 font-semibold">Ends</th>
                <th className="pb-2 font-semibold">Subject</th>
              </tr>
            </thead>
            <tbody>
              {patents.map((p, i) => (
                <PatentRow key={`${p.ep ?? p.tr ?? p.wo}-${i}`} p={p} region={region} onOpenEp={onOpenEp} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {r.remarks.length > 0 && (
        <ul className="mt-4 space-y-1 border-t border-line px-5 pt-4 text-[13.5px] text-ink/85 sm:px-6">
          {r.remarks.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      )}

      <div className="mt-4 border-t border-line bg-sand/50 px-5 py-2.5 sm:px-6">
        <button type="button" onClick={() => setShowText((x) => !x)} aria-expanded={showText} className="text-[12.5px] font-medium text-mute hover:text-ink">
          {showText ? "Hide original text" : "Original text"}
        </button>
        {showText && <p className="mt-2 pb-2 text-[13px] whitespace-pre-line text-ink/80">{r.notes || "—"}</p>}
      </div>
    </article>
  );
}

const FLAG: Record<NonNullable<LibraryPatent["flag"]>, string> = {
  revoked: "Revoked",
  "revoked-appeal": "Revoked · under appeal",
  withdrawn: "Withdrawn",
  expired: "Expired",
  invalid: "Not valid",
};

const TR_COLOR: Record<LibraryPatent["tr_validity"], string> = {
  validated: "#B8540B",
  possibly: "#5E5A55",
  invalid: "#256B42",
  expired: "#8A8580",
  unknown: "#A8A29E",
};

function PatentRow({ p, region, onOpenEp }: { p: LibraryPatent; region: DrugRegion; onOpenEp: (ep: string) => void }) {
  const end = patentEnd(p, region === "ALL" ? "ALL" : region);
  const year = end ? Number(/\d{4}/.exec(end)?.[0]) : null;
  const past = !!year && year < new Date().getFullYear();
  // A revocation under appeal is not final: keep the row and its end date in full colour.
  const dim = past || (!!p.flag && p.flag !== "revoked-appeal");
  return (
    <tr className={`border-t border-line align-top ${dim ? "text-ink/55" : "text-ink"}`}>
      <td className="py-2.5 pr-4 whitespace-nowrap">
        {p.ep ? (
          <button
            type="button"
            onClick={() => onOpenEp(p.ep!)}
            title="Open in PIT Europe"
            className="font-medium text-ink underline decoration-black/20 underline-offset-4 hover:decoration-orange"
          >
            {p.ep}
          </button>
        ) : (
          <span className="font-medium">{p.wo ?? p.tr}</span>
        )}
        {p.tr && p.ep && <span className="block text-[12px] text-mute">{p.tr}</span>}
        {p.wo && p.ep && <span className="block text-[12px] text-mute">{p.wo}</span>}
      </td>
      {region !== "EU" && (
        <td className="py-2.5 pr-4 text-[13px] whitespace-nowrap" style={{ color: TR_COLOR[p.tr_validity] }}>
          {patentTrLabel(p)}
        </td>
      )}
      <td className="py-2.5 pr-4 whitespace-nowrap tabular">
        {p.flag && p.flag !== "revoked-appeal" ? (
          <span className="font-medium text-[#A12F2F]">{FLAG[p.flag]}</span>
        ) : end ? (
          /^\d{4}-\d{2}-\d{2}$/.test(end) ? formatDate(end) : end
        ) : (
          "—"
        )}
        {p.flag === "revoked-appeal" && <span className="block text-[12px] font-medium text-[#A12F2F]">{FLAG[p.flag]}</span>}
        {p.expiry.spc && <span className="ml-1.5 text-[12px] text-mute">SPC</span>}
        {region === "ALL" && (p.expiry.tr || p.expiry.eu) && (
          <span className="block text-[12px] text-mute">
            {p.expiry.tr && `TR ${p.expiry.tr}`}
            {p.expiry.tr && p.expiry.eu && " · "}
            {p.expiry.eu && `EU ${p.expiry.eu}`}
          </span>
        )}
      </td>
      <td className="py-2.5">{p.subject ?? "—"}</td>
    </tr>
  );
}
