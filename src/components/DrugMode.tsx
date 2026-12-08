"use client";

import { Pill } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { formatDate, todayIso } from "@/lib/dates";
import type { LibraryPatent, LibraryRecord, ProtectionValue, Region } from "@/lib/library/model";
import { searchLibrary, type MatchKind, type SearchHit } from "@/lib/library/search";
import { patentEnd, patentTrLabel, protectionState, regionSummary } from "@/lib/library/status";
import { euProtection, type EmaData } from "@/lib/ema/medicines";
import type { SpcEvent } from "@/lib/spc/fromLegal";
import { LibraryPanel } from "./LibraryPanel";
import { OPS_ACTIVITY_EVENT } from "./UsageMeter";
import { useEma } from "./useEma";
import { inPage, pageUrl } from "./links";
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
  const ema = useEma(region !== "TR" && !!query);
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
                    <RecordCard key={h.record.id} hit={h} region={region} today={today} onOpenEp={onOpenEp} ema={ema} />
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

function RecordCard({
  hit,
  region,
  today,
  onOpenEp,
  ema,
}: {
  hit: SearchHit;
  region: DrugRegion;
  today: string;
  onOpenEp: (ep: string) => void;
  ema: { data: EmaData | null; error: string | null };
}) {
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
        {region !== "TR" && <EuRegulatory record={r} ema={ema} today={today} />}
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
  const [spcOpen, setSpcOpen] = useState(false);
  const cols = region === "EU" ? 3 : 4;
  const end = patentEnd(p, region === "ALL" ? "ALL" : region);
  const year = end ? Number(/\d{4}/.exec(end)?.[0]) : null;
  const past = !!year && year < new Date().getFullYear();
  // A revocation under appeal is not final: keep the row and its end date in full colour.
  const dim = past || (!!p.flag && p.flag !== "revoked-appeal");
  return (
    <>
    <tr className={`border-t border-line align-top ${dim ? "text-ink/55" : "text-ink"}`}>
      <td className="py-2.5 pr-4 whitespace-nowrap">
        {p.ep ? (
          <a
            href={pageUrl.europe(p.ep)}
            onClick={inPage(() => onOpenEp(p.ep!))}
            title="Open in PIT Europe (Ctrl/Cmd-click: new tab)"
            className="font-medium text-ink underline decoration-black/20 underline-offset-4 hover:decoration-orange"
          >
            {p.ep}
          </a>
        ) : (
          <span className="font-medium">{p.wo ?? p.tr}</span>
        )}
        {p.tr && p.ep && <span className="block text-[12px] text-mute">{p.tr}</span>}
        {p.wo && p.ep && <span className="block text-[12px] text-mute">{p.wo}</span>}
        {p.ep && region !== "TR" && (
          <button
            type="button"
            onClick={() => setSpcOpen((x) => !x)}
            aria-expanded={spcOpen}
            className="mt-1 block text-[12px] font-medium text-orange-text underline-offset-4 hover:underline"
          >
            {spcOpen ? "Hide SPC" : "SPC (EPO data)"}
          </button>
        )}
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
    {spcOpen && p.ep && (
      <tr>
        <td colSpan={cols} className="pb-3">
          <SpcList ep={p.ep} />
        </td>
      </tr>
    )}
    </>
  );
}

const spcCache = new Map<string, SpcEvent[]>();

/** SPC legal events of the patent's family (EPO INPADOC). */
function SpcList({ ep }: { ep: string }) {
  const [state, setState] = useState<{ events: SpcEvent[] | null; error: string | null }>(() => ({
    events: spcCache.get(ep) ?? null,
    error: null,
  }));
  useEffect(() => {
    if (spcCache.has(ep)) return;
    const ctrl = new AbortController();
    fetch(`/api/spc?number=${encodeURIComponent(ep)}`, { signal: ctrl.signal })
      .then(async (res) => {
        window.dispatchEvent(new Event(OPS_ACTIVITY_EVENT));
        const body = (await res.json()) as { ok: true; data: { events: SpcEvent[] } } | { ok: false; error: { message: string } };
        if (body.ok) {
          spcCache.set(ep, body.data.events);
          setState({ events: body.data.events, error: null });
        } else setState({ events: null, error: body.error.message });
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setState({ events: null, error: "The SPC data could not be retrieved." });
      });
    return () => ctrl.abort();
  }, [ep]);

  return (
    <div className="rounded-[8px] bg-sand/70 px-4 py-3 text-[13px]">
      {state.error ? (
        <p className="text-[#A12F2F]">{state.error}</p>
      ) : !state.events ? (
        <p className="animate-pulse text-mute">Retrieving SPC events for the {ep} family from the EPO…</p>
      ) : state.events.length === 0 ? (
        <p className="text-mute">No SPC events in the EPO legal-event data for the {ep} family. National SPC registers may still list one.</p>
      ) : (
        <ul className="space-y-1.5">
          {state.events.map((e, i) => {
            const free = e.text.map((t) => /Free Format Text\s+(.*)$/i.exec(t)?.[1]).filter(Boolean);
            return (
              <li key={i} className="grid grid-cols-[34px_86px_1fr] gap-x-2">
                <span className="font-semibold text-ink">{e.country}</span>
                <span className="text-mute tabular">{formatDate(e.date)}</span>
                <span className="text-ink">
                  {e.description ?? e.code}
                  {free.map((f, k) => (
                    <span key={k} className="block text-[12px] text-mute">
                      {f}
                    </span>
                  ))}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-2 text-[11.5px] text-mute">Source: EPO INPADOC legal events. Coverage differs by country.</p>
    </div>
  );
}

/** EU regulatory data protection from the EMA list of centrally authorised medicines. */
function EuRegulatory({ record, ema, today }: { record: LibraryRecord; ema: { data: EmaData | null; error: string | null }; today: string }) {
  if (ema.error) return <p className="mt-3 text-[12.5px] text-mute">EMA data not available: {ema.error}</p>;
  if (!ema.data) return <p className="mt-3 animate-pulse text-[12.5px] text-mute">Checking EMA authorisations…</p>;
  const p = euProtection(record.ingredients, ema.data);
  if (!p || !p.reference) {
    return (
      <p className="mt-3 text-[12.5px] text-mute">
        EMA: no centrally authorised reference medicine with exactly these active substances
        {p?.generics ? ` (${p.generics} generic/biosimilar)` : ""}.
      </p>
    );
  }
  const lib = record.eu.dataProtection;
  const compare =
    lib.kind !== "date" || !lib.date
      ? null
      : lib.date === p.dataExclusivityEnd
        ? { ok: true, text: "same as library" }
        : lib.date === p.marketProtectionEnd
          ? { ok: false, text: `library shows ${formatDate(lib.date)} = end of market protection (10 years)` }
          : { ok: false, text: `library: ${formatDate(lib.date)}` };
  const d = (iso: string | null) => (iso ? <span className={iso >= today ? "font-semibold text-[#B8540B]" : "text-mute"}>{formatDate(iso)}</span> : "—");
  return (
    <div className="mt-4 rounded-[8px] border border-line px-4 py-3 text-[13.5px]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[11.5px] font-semibold tracking-[0.12em] text-mute uppercase">EU regulatory protection · EMA</p>
        {p.reference.url && (
          <a href={p.reference.url} target="_blank" rel="noopener noreferrer" className="text-[12.5px] text-mute underline-offset-4 hover:text-ink hover:underline">
            {p.reference.name} EPAR ↗
          </a>
        )}
      </div>
      <dl className="mt-2 grid grid-cols-[170px_1fr] gap-x-3 gap-y-1">
        <dt className="text-mute">First EU authorisation</dt>
        <dd>
          {p.reference.name} · {formatDate(p.reference.authorised)}
        </dd>
        <dt className="text-mute">Data exclusivity</dt>
        <dd>
          {d(p.dataExclusivityEnd)}
          {compare && <span className={`ml-2 text-[12px] ${compare.ok ? "text-[#256B42]" : "text-[#B8540B]"}`}>{compare.ok ? "✓ " : ""}{compare.text}</span>}
        </dd>
        <dt className="text-mute">Market protection</dt>
        <dd>
          {d(p.marketProtectionEnd)} <span className="text-[12px] text-mute">· {formatDate(p.marketProtectionMaxEnd)} with +1 year (new indication)</span>
        </dd>
        {p.orphan.map((o) => (
          <Fragment key={o.medicine.name}>
            <dt className="text-mute">Orphan market exclusivity</dt>
            <dd>
              {d(o.end)} <span className="text-[12px] text-mute">· {o.medicine.name}, per orphan indication</span>
            </dd>
          </Fragment>
        ))}
        <dt className="text-mute">Generics / biosimilars</dt>
        <dd>{p.generics ? `${p.generics} centrally authorised` : "none centrally authorised"}</dd>
      </dl>
      <p className="mt-2 text-[11.5px] text-mute">
        Calculated from the first centralised EU authorisation (8 + 2 + 1 years). Earlier national authorisations are not in the EMA list.
      </p>
    </div>
  );
}
