"use client";

import { Pill } from "lucide-react";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { formatDate, todayIso } from "@/lib/dates";
import type { LibraryPatent, LibraryRecord, ProtectionValue } from "@/lib/library/model";
import { searchLibrary, type MatchKind, type SearchHit } from "@/lib/library/search";
import { patentEnd, patentTrLabel, protectionState, regionSummary } from "@/lib/library/status";
import { latestGrantedTerm, type DrugRegionPatents } from "@/lib/library/regions";
import type { LatinApplication, LatinTone } from "@/lib/latin/buildLatin";
import { euProtection, type EmaData } from "@/lib/ema/medicines";
import { canadaRegulatory, CIPO_PATENT_URL, type CanadaRegulatory, type HcRegisters } from "@/lib/canada/register";
import type { SpcEvent } from "@/lib/spc/fromLegal";
import { LibraryPanel } from "./LibraryPanel";
import { OPS_ACTIVITY_EVENT } from "./UsageMeter";
import { useEma } from "./useEma";
import { useShared } from "./useShared";
import { inPage, newTab, pageUrl } from "./links";
import { useLibrary } from "./useLibrary";

export type DrugRegion = "ALL" | "TR" | "EU" | "CA" | "LA";
export const DRUG_REGIONS: DrugRegion[] = ["ALL", "TR", "EU", "CA", "LA"];
const REGION_LABEL: Record<DrugRegion, string> = { ALL: "Global", TR: "Türkiye", EU: "Europe", CA: "Canada", LA: "Latin America" };

const GROUP: Record<MatchKind, string> = {
  exact: "Exact match",
  combination: "Combinations",
  component: "Single ingredients",
  patent: "Patent number",
  text: "Title or notes",
};

/**
 * PIT Drug: active ingredient or combination → one page per medicine, with patents and
 * data protection for Türkiye, Europe, Canada and Latin America.
 */
export function DrugMode({
  query,
  record: recordTitle,
  region,
  onRegion,
  onOpenRecord,
  openLibrary = false,
}: {
  query: string;
  /** Title of the medicine whose page is open (several results: chosen from the list). */
  record: string | null;
  region: DrugRegion;
  onRegion: (r: DrugRegion) => void;
  onOpenRecord: (title: string) => void;
  openLibrary?: boolean;
}) {
  const lib = useLibrary();
  const [showPanel, setShowPanel] = useState(openLibrary || !query);
  const hits = useMemo(() => (lib.library && query ? searchLibrary(lib.library.records, query) : []), [lib.library, query]);
  const record = useMemo(() => {
    if (!lib.library) return null;
    if (recordTitle) return hits.find((h) => h.record.title === recordTitle)?.record ?? lib.library.records.find((r) => r.title === recordTitle) ?? null;
    return hits.length === 1 ? hits[0].record : null;
  }, [lib.library, hits, recordTitle]);
  const patentHit = record ? hits.find((h) => h.record === record && h.kind === "patent") : undefined;
  const noLibrary = !lib.loading && !lib.library;

  return (
    <div>
      <section className="relative isolate overflow-hidden bg-ink text-white">
        <div className="pointer-events-none absolute -top-40 -right-40 -z-10 size-[520px] rounded-full bg-orange/20 blur-[120px]" aria-hidden />
        <div className="mx-auto max-w-6xl px-5 pt-10 pb-8 sm:px-8">
          <p className="flex items-center gap-2 text-[13px] font-medium tracking-[0.08em] text-orange uppercase">
            <Pill className="size-4" aria-hidden />
            PIT Drug
          </p>
          <h1 className="pit-rise mt-3 text-[36px] leading-[1.08] font-medium tracking-[-0.02em] sm:text-[40px]">
            {record ? record.title : query || "Drug patent library"}
          </h1>
          {record && hits.length > 1 && (
            <a
              href={pageUrl.drug(query, region)}
              onClick={inPage(() => onOpenRecord(""))}
              className="mt-3 inline-block text-[13.5px] text-white/65 underline-offset-4 hover:text-white hover:underline"
            >
              ← {hits.length} results for “{query}”
            </a>
          )}
          {record && (
            <div className="mt-7">
              <RegionTabs value={region} onChange={onRegion} />
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
        {(showPanel || noLibrary) && !record && (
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

        {record ? (
          <RecordPage key={record.id} record={record} region={region} patents={patentHit?.patents} />
        ) : (
          lib.library &&
          query && <ResultList hits={hits} query={query} region={region} onOpen={onOpenRecord} />
        )}
        {lib.library && !query && !record && <p className="text-[14px] text-mute">Enter an active ingredient or combination in the search field.</p>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Result list                                                         */
/* ------------------------------------------------------------------ */

function ResultList({ hits, query, region, onOpen }: { hits: SearchHit[]; query: string; region: DrugRegion; onOpen: (title: string) => void }) {
  const today = todayIso();
  const groups = useMemo(() => {
    const g = new Map<MatchKind, SearchHit[]>();
    for (const h of hits) g.set(h.kind, [...(g.get(h.kind) ?? []), h]);
    return [...g.entries()];
  }, [hits]);
  if (!hits.length) return <p className="text-[14px] text-mute">No medicine for “{query}” in the library.</p>;
  return (
    <div className="space-y-9">
      {groups.map(([kind, list]) => (
        <section key={kind}>
          <h2 className="text-[12px] font-semibold tracking-[0.16em] text-mute uppercase">{GROUP[kind]}</h2>
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-[10px] border border-line bg-white">
            {list.map((h) => {
              const tr = regionSummary(h.record, "TR", today);
              const eu = regionSummary(h.record, "EU", today);
              return (
                <li key={h.record.id}>
                  <a
                    href={pageUrl.drug(query, region, h.record.title)}
                    onClick={inPage(() => onOpen(h.record.title))}
                    className="group flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-4 transition-colors hover:bg-sand/60 sm:px-6"
                  >
                    <span className="text-[16.5px] font-medium text-ink group-hover:text-orange-text">{h.record.title}</span>
                    <span className="flex gap-5 text-[13px] text-mute tabular">
                      <Until label="TR" until={tr.until} none={tr.none} />
                      <Until label="EU" until={eu.until} none={eu.none} />
                      <span aria-hidden className="text-ink/30 group-hover:text-orange-text">→</span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Until({ label, until, none }: { label: string; until: string | null; none: boolean }) {
  return (
    <span>
      <span className="font-semibold text-ink/70">{label}</span>{" "}
      {until ? <span className="font-medium text-orange-text">{formatDate(until)}</span> : none ? "ended" : "—"}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Medicine page                                                       */
/* ------------------------------------------------------------------ */

export function RegionTabs({ value, onChange }: { value: DrugRegion; onChange: (r: DrugRegion) => void }) {
  return (
    <div role="tablist" aria-label="Region" className="-mx-1 flex gap-1 overflow-x-auto text-[14px]">
      {DRUG_REGIONS.map((r) => {
        const on = r === value;
        return (
          <button
            key={r}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(r)}
            className={`shrink-0 rounded-full px-4 py-1.5 font-medium transition-colors ${
              on ? "bg-white text-ink" : "text-white/70 hover:bg-white/10 hover:text-white"
            }`}
          >
            {REGION_LABEL[r]}
          </button>
        );
      })}
    </div>
  );
}

function RecordPage({ record: r, region, patents }: { record: LibraryRecord; region: DrugRegion; patents?: LibraryPatent[] }) {
  const today = todayIso();
  const [showText, setShowText] = useState(false);
  const list = patents ?? r.patents;
  const eps = useMemo(() => [...new Set(r.patents.map((p) => p.ep).filter((x): x is string => !!x))], [r.patents]);
  const needsFamily = (region === "ALL" || region === "CA" || region === "LA") && eps.length > 0;
  const family = useShared<DrugRegionPatents[]>(needsFamily ? `/api/drug-regions?eps=${encodeURIComponent(eps.join(","))}` : null);
  useEffect(() => {
    if (family.data) window.dispatchEvent(new Event(OPS_ACTIVITY_EVENT));
  }, [family.data]);
  const ema = useEma(region === "ALL" || region === "EU");
  const hc = useShared<HcRegisters>(region === "ALL" || region === "CA" ? "/api/canada-register" : null);
  const canada = useMemo(() => (hc.data ? canadaRegulatory(r.ingredients, hc.data) : null), [hc.data, r.ingredients]);

  return (
    <div className="space-y-10">
      {region === "ALL" && <GlobalSummary record={r} today={today} family={family} ema={ema.data} canada={canada} hasEps={eps.length > 0} />}

      {region === "TR" && (
        <>
          <LibraryProtection record={r} which="TR" today={today} />
          <PatentTable patents={list} region="TR" />
        </>
      )}

      {region === "EU" && (
        <>
          <LibraryProtection record={r} which="EU" today={today} />
          <EuRegulatory record={r} ema={ema} today={today} />
          <PatentTable patents={list} region="EU" />
        </>
      )}

      {region === "CA" && (
        <>
          <CanadaDataProtection canada={canada} error={hc.error} hc={hc.data} today={today} />
          <NationalPatents region="CA" family={family} hasEps={eps.length > 0} today={today} />
        </>
      )}

      {region === "LA" && (
        <>
          <Block title="Data protection">
            <p className="text-[14px] text-mute">No public register for Latin America.</p>
          </Block>
          <NationalPatents region="LA" family={family} hasEps={eps.length > 0} today={today} />
        </>
      )}

      {r.remarks.length > 0 && (region === "ALL" || region === "TR" || region === "EU") && (
        <ul className="space-y-1 text-[13.5px] text-ink/80">
          {r.remarks.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      )}

      <div className="border-t border-line pt-4">
        <button type="button" onClick={() => setShowText((x) => !x)} aria-expanded={showText} className="text-[13px] font-medium text-mute hover:text-ink">
          {showText ? "Hide library text" : "Library text"}
        </button>
        {showText && <p className="mt-2 text-[13px] whitespace-pre-line text-ink/80">{r.notes || "—"}</p>}
      </div>
    </div>
  );
}

function Block({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
        <h2 className="text-[12px] font-semibold tracking-[0.14em] text-mute uppercase">{title}</h2>
        {aside && <div className="text-[12.5px] text-mute">{aside}</div>}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** A date: orange while running, grey once past. */
function D({ iso, today }: { iso: string | null | undefined; today: string }) {
  if (!iso) return <span className="text-mute">—</span>;
  return <span className={`tabular ${iso >= today ? "font-semibold text-orange-text" : "text-mute"}`}>{formatDate(iso)}</span>;
}

const STATE_STYLE: Record<string, { text: string; color: string }> = {
  active: { text: "", color: "#B8540B" },
  ended: { text: "", color: "#8A8580" },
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
      {v.note && <span className="ml-1.5 text-[12px] text-mute">({v.note})</span>}
    </span>
  );
}

const th = "pb-2 text-[11.5px] font-semibold tracking-[0.1em] text-mute uppercase";
const td = "py-2.5 pr-4 align-top";

/* ---------------- Global ---------------- */

function GlobalSummary({
  record: r,
  today,
  family,
  ema,
  canada,
  hasEps,
}: {
  record: LibraryRecord;
  today: string;
  family: { data: DrugRegionPatents[] | null; error: string | null };
  ema: EmaData | null;
  canada: CanadaRegulatory | null;
  hasEps: boolean;
}) {
  const eu = ema ? euProtection(r.ingredients, ema) : null;
  const ca = family.data ? latestGrantedTerm(family.data.flatMap((f) => f.canada.filter((a) => a.relation === "direct"))) : null;
  const caDp = canada?.dataProtection.map((m) => m.row.ends).sort().at(-1) ?? null;
  const caCsp = canada?.csp.filter((m) => m.row.status === "Issued" && m.row.ends).map((m) => m.row.ends!).sort().at(-1) ?? null;
  const la = family.data ? latinByCountry(family.data) : null;
  const loading = <span className="animate-pulse text-mute">…</span>;
  const familyCell = (v: ReactNode) => (!hasEps ? <span className="text-mute">No EP patent in the library</span> : family.error ? <span className="text-mute">Not retrieved</span> : !family.data ? loading : v);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-left text-[14.5px]">
        <thead>
          <tr>
            <th className={`${th} w-[150px]`}></th>
            <th className={th}>Patent</th>
            <th className={th}>Data protection</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-line">
            <td className={`${td} font-semibold`}>Türkiye</td>
            <td className={td}><Protection v={r.tr.molecule} today={today} /></td>
            <td className={td}><Protection v={r.tr.dataProtection} today={today} /></td>
          </tr>
          <tr className="border-t border-line">
            <td className={`${td} font-semibold`}>Europe</td>
            <td className={td}><Protection v={r.eu.molecule} today={today} /></td>
            <td className={td}>
              {r.eu.dataProtection.kind !== "empty" ? (
                <Protection v={r.eu.dataProtection} today={today} />
              ) : eu?.reference ? (
                <D iso={eu.dataExclusivityEnd} today={today} />
              ) : (
                <span className="text-mute">—</span>
              )}
            </td>
          </tr>
          <tr className="border-t border-line">
            <td className={`${td} font-semibold`}>Canada</td>
            <td className={td}>
              {familyCell(
                ca ? (
                  <>
                    <D iso={ca.date} today={today} />
                    {caCsp && caCsp > ca.date && (
                      <span className="block text-[12.5px] text-mute">
                        CSP until <D iso={caCsp} today={today} />
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-mute">No granted patent found</span>
                ),
              )}
            </td>
            <td className={td}>{!canada ? loading : caDp ? <D iso={caDp} today={today} /> : <span className="text-mute">Not listed</span>}</td>
          </tr>
          <tr className="border-t border-line">
            <td className={`${td} font-semibold`}>Latin America</td>
            <td className={td}>
              {familyCell(
                la && la.length ? (
                  <span className="flex flex-wrap gap-x-4 gap-y-1">
                    {la.map((c) => (
                      <span key={c.country}>
                        <span className="font-semibold text-ink/70">{c.country}</span> <D iso={c.until} today={today} />
                      </span>
                    ))}
                  </span>
                ) : (
                  <span className="text-mute">No granted patent found</span>
                ),
              )}
            </td>
            <td className={`${td} text-mute`}>No public register</td>
          </tr>
        </tbody>
      </table>
      {r.earliestLaunch.kind !== "empty" && (
        <p className="mt-3 text-[14px]">
          <span className="text-mute">Earliest launch (TR): </span>
          <Protection v={r.earliestLaunch} today={today} />
        </p>
      )}
    </div>
  );
}

function latinByCountry(family: DrugRegionPatents[]): { country: string; until: string }[] {
  const m = new Map<string, string>();
  for (const f of family)
    for (const a of f.latin)
      if (a.relation === "direct" && a.status.code === "granted" && a.termEnd && (!m.has(a.country) || a.termEnd > m.get(a.country)!)) m.set(a.country, a.termEnd);
  return [...m.entries()].map(([country, until]) => ({ country, until })).sort((a, b) => a.country.localeCompare(b.country));
}

/* ---------------- Türkiye / Europe (library) ---------------- */

function LibraryProtection({ record: r, which, today }: { record: LibraryRecord; which: "TR" | "EU"; today: string }) {
  const v = which === "TR" ? r.tr : r.eu;
  const sum = regionSummary(r, which, today);
  return (
    <dl className="grid grid-cols-2 gap-6 sm:grid-cols-4">
      <Fact label="Molecule patent"><Protection v={v.molecule} today={today} /></Fact>
      <Fact label="Data protection"><Protection v={v.dataProtection} today={today} /></Fact>
      <Fact label="Protected until">
        {sum.until ? <D iso={sum.until} today={today} /> : sum.none ? <span className="font-medium text-[#256B42]">Not protected</span> : <span className="text-mute">—</span>}
      </Fact>
      {which === "TR" && r.earliestLaunch.kind !== "empty" && (
        <Fact label="Earliest launch"><Protection v={r.earliestLaunch} today={today} /></Fact>
      )}
    </dl>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[12.5px] text-mute">{label}</dt>
      <dd className="mt-1 text-[18px]">{children}</dd>
    </div>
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

function PatentTable({ patents, region }: { patents: LibraryPatent[]; region: "TR" | "EU" }) {
  return (
    <Block title="Patents">
      {patents.length === 0 ? (
        <p className="text-[14px] text-mute">No patent in the library.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-[14px]">
            <thead>
              <tr>
                <th className={th}>Patent</th>
                {region === "TR" && <th className={th}>Türkiye</th>}
                <th className={th}>Ends</th>
                <th className={th}>Subject</th>
              </tr>
            </thead>
            <tbody>
              {patents.map((p, i) => (
                <PatentRow key={`${p.ep ?? p.tr ?? p.wo}-${i}`} p={p} region={region} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Block>
  );
}

function EpLink({ ep }: { ep: string }) {
  return (
    <a
      href={pageUrl.europe(ep)}
      {...newTab}
      title="Open in PIT Europe (new tab)"
      className="font-medium text-ink underline decoration-black/20 underline-offset-4 hover:decoration-orange"
    >
      {ep}
    </a>
  );
}

function PatentRow({ p, region }: { p: LibraryPatent; region: "TR" | "EU" }) {
  const [spcOpen, setSpcOpen] = useState(false);
  const end = patentEnd(p, region);
  const year = end ? Number(/\d{4}/.exec(end)?.[0]) : null;
  const past = !!year && year < new Date().getFullYear();
  // A revocation under appeal is not final: keep the row in full colour.
  const dim = past || (!!p.flag && p.flag !== "revoked-appeal");
  return (
    <>
      <tr className={`border-t border-line align-top ${dim ? "text-ink/55" : "text-ink"}`}>
        <td className={`${td} whitespace-nowrap`}>
          {p.ep ? <EpLink ep={p.ep} /> : <span className="font-medium">{p.wo ?? p.tr}</span>}
          {region === "TR" && p.tr && p.ep && <span className="block text-[12px] text-mute">{p.tr}</span>}
          {p.ep && region === "EU" && (
            <button
              type="button"
              onClick={() => setSpcOpen((x) => !x)}
              aria-expanded={spcOpen}
              className="mt-1 block text-[12.5px] font-medium text-orange-text underline-offset-4 hover:underline"
            >
              {spcOpen ? "Hide SPC" : "SPC"}
            </button>
          )}
        </td>
        {region === "TR" && (
          <td className={`${td} text-[13.5px] whitespace-nowrap`} style={{ color: TR_COLOR[p.tr_validity] }}>
            {patentTrLabel(p)}
          </td>
        )}
        <td className={`${td} whitespace-nowrap tabular`}>
          {p.flag && p.flag !== "revoked-appeal" ? (
            <span className="font-medium text-[#A12F2F]">{FLAG[p.flag]}</span>
          ) : end ? (
            /^\d{4}-\d{2}-\d{2}$/.test(end) ? formatDate(end) : end
          ) : (
            "—"
          )}
          {p.flag === "revoked-appeal" && <span className="block text-[12px] font-medium text-[#A12F2F]">{FLAG[p.flag]}</span>}
          {p.expiry.spc && <span className="ml-1.5 text-[12px] text-mute">SPC</span>}
        </td>
        <td className="py-2.5">{p.subject ?? "—"}</td>
      </tr>
      {spcOpen && p.ep && (
        <tr>
          <td colSpan={3} className="pb-3">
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
  const [state, setState] = useState<{ events: SpcEvent[] | null; error: string | null }>(() => ({ events: spcCache.get(ep) ?? null, error: null }));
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
        <p className="animate-pulse text-mute">Loading SPC records…</p>
      ) : state.events.length === 0 ? (
        <p className="text-mute">No SPC record in the EPO data.</p>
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
    </div>
  );
}

/** EU regulatory data protection from the EMA list of centrally authorised medicines. */
function EuRegulatory({ record, ema, today }: { record: LibraryRecord; ema: { data: EmaData | null; error: string | null }; today: string }) {
  const p = ema.data ? euProtection(record.ingredients, ema.data) : null;
  const lib = record.eu.dataProtection;
  const aside = p?.reference?.url ? (
    <a href={p.reference.url} {...newTab} className="underline-offset-4 hover:text-ink hover:underline">
      {p.reference.name} EPAR ↗
    </a>
  ) : null;
  return (
    <Block title="EU data protection · EMA" aside={aside}>
      {ema.error ? (
        <p className="text-[14px] text-mute">EMA data not available.</p>
      ) : !ema.data ? (
        <p className="animate-pulse text-[14px] text-mute">Loading…</p>
      ) : !p?.reference ? (
        <p className="text-[14px] text-mute">No centrally authorised reference medicine with these active substances.</p>
      ) : (
        <dl className="grid grid-cols-[170px_1fr] gap-x-3 gap-y-1.5 text-[14px]">
          <dt className="text-mute">First EU authorisation</dt>
          <dd>
            {p.reference.name} · {formatDate(p.reference.authorised)}
          </dd>
          <dt className="text-mute">Data exclusivity (8 y)</dt>
          <dd>
            <D iso={p.dataExclusivityEnd} today={today} />
            {lib.kind === "date" && lib.date && (
              <span className={`ml-2 text-[12.5px] ${lib.date === p.dataExclusivityEnd ? "text-[#256B42]" : "text-orange-text"}`}>
                {lib.date === p.dataExclusivityEnd ? "✓ library" : `library: ${formatDate(lib.date)}`}
              </span>
            )}
          </dd>
          <dt className="text-mute">Market protection (10 y)</dt>
          <dd>
            <D iso={p.marketProtectionEnd} today={today} />
            <span className="ml-2 text-[12.5px] text-mute">+1 y: {formatDate(p.marketProtectionMaxEnd)}</span>
          </dd>
          {p.orphan.map((o) => (
            <Fragment key={o.medicine.name}>
              <dt className="text-mute">Orphan exclusivity</dt>
              <dd>
                <D iso={o.end} today={today} /> <span className="text-[12.5px] text-mute">· {o.medicine.name}</span>
              </dd>
            </Fragment>
          ))}
          <dt className="text-mute">Generics</dt>
          <dd>{p.generics ? `${p.generics} authorised` : "None authorised centrally"}</dd>
        </dl>
      )}
    </Block>
  );
}

/* ---------------- Canada ---------------- */

function CanadaDataProtection({ canada, error, hc, today }: { canada: CanadaRegulatory | null; error: string | null; hc: HcRegisters | null; today: string }) {
  const asOf = hc?.innovativeDrugs.asOf;
  return (
    <>
      <Block title="Data protection · Health Canada" aside={asOf ? `Register as of ${formatDate(asOf)}` : null}>
        {error ? (
          <p className="text-[14px] text-mute">Register not available.</p>
        ) : !canada ? (
          <p className="animate-pulse text-[14px] text-mute">Loading…</p>
        ) : !canada.dataProtection.length ? (
          <p className="text-[14px] text-mute">Not listed in the Register of Innovative Drugs.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-[14px]">
              <thead>
                <tr>
                  <th className={th}>Ingredient</th>
                  <th className={th}>Innovative drug</th>
                  <th className={th}>NOC</th>
                  <th className={th}>No generic filing until</th>
                  <th className={th}>Data protection ends</th>
                </tr>
              </thead>
              <tbody>
                {canada.dataProtection.map(({ row }) => (
                  <tr key={row.submission + row.ingredients} className="border-t border-line">
                    <td className={td}>{row.ingredients}</td>
                    <td className={td}>
                      {row.drug}
                      {row.variations && <span className="block text-[12.5px] text-mute">Also: {row.variations}</span>}
                    </td>
                    <td className={`${td} tabular`}>{formatDate(row.noc)}</td>
                    <td className={td}><D iso={row.noFile || null} today={today} /></td>
                    <td className={td}>
                      <D iso={row.ends} today={today} />
                      {row.pediatric && <span className="block text-[12.5px] text-mute">incl. paediatric +6 months</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {canada.notListed.length > 0 && <p className="mt-2 text-[13px] text-mute">Not listed: {canada.notListed.join(", ")}</p>}
          </div>
        )}
      </Block>
      {canada && canada.csp.length > 0 && (
        <Block title="Certificates of supplementary protection (CSP)" aside={hc?.csp.asOf ? `Register as of ${formatDate(hc.csp.asOf)}` : null}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-[14px]">
              <thead>
                <tr>
                  <th className={th}>CSP</th>
                  <th className={th}>Ingredients</th>
                  <th className={th}>Patent</th>
                  <th className={th}>Status</th>
                  <th className={th}>CSP ends</th>
                </tr>
              </thead>
              <tbody>
                {canada.csp.map(({ row }) => (
                  <tr key={row.csp} className="border-t border-line">
                    <td className={`${td} tabular`}>{row.csp}</td>
                    <td className={td}>{row.ingredients}</td>
                    <td className={td}>
                      <a href={CIPO_PATENT_URL(row.patent)} {...newTab} className="underline decoration-black/20 underline-offset-4 hover:decoration-orange">
                        CA {row.patent}
                      </a>
                      {row.patentExpiry && <span className="block text-[12.5px] text-mute">expires {formatDate(row.patentExpiry)}</span>}
                    </td>
                    <td className={td}>{row.status ?? "—"}</td>
                    <td className={td}><D iso={row.ends} today={today} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Block>
      )}
    </>
  );
}

/* ---------------- Canada / Latin America patents ---------------- */

const TONE: Record<LatinTone, string> = { positive: "#256B42", negative: "#A12F2F", pending: "#B8540B", neutral: "#5E5A55" };

function NationalPatents({
  region,
  family,
  hasEps,
  today,
}: {
  region: "CA" | "LA";
  family: { data: DrugRegionPatents[] | null; error: string | null };
  hasEps: boolean;
  today: string;
}) {
  const rows: { app: LatinApplication; ep: string }[] = [];
  const seen = new Set<string>();
  for (const f of family.data ?? [])
    for (const app of region === "CA" ? f.canada : f.latin) {
      const key = `${app.country}${app.applicationNumber}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ app, ep: f.ep });
    }
  rows.sort((a, b) => a.app.country.localeCompare(b.app.country) || Number(b.app.relation === "direct") - Number(a.app.relation === "direct"));
  const failed = family.data?.filter((f) => f.error) ?? [];

  return (
    <Block title="Patents" aside={family.data ? "From the EP patents' families (EPO)" : null}>
      {!hasEps ? (
        <p className="text-[14px] text-mute">No EP patent in the library to follow.</p>
      ) : family.error ? (
        <p className="text-[14px] text-[#A12F2F]">{family.error}</p>
      ) : !family.data ? (
        <p className="animate-pulse text-[14px] text-mute">Loading the patent families from the EPO…</p>
      ) : rows.length === 0 ? (
        <p className="text-[14px] text-mute">No {region === "CA" ? "Canadian" : "Latin American"} family member found.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-[14px]">
            <thead>
              <tr>
                <th className={th}>Patent</th>
                <th className={th}>Status</th>
                <th className={th}>Term ends</th>
                <th className={th}>From</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ app, ep }) => {
                const digits = app.applicationNumber.replace(/\D/g, "");
                const link = app.country === "CA" ? CIPO_PATENT_URL(digits) : app.office?.url ?? app.espacenetUrl;
                const pub = app.publications.at(-1)?.number;
                return (
                  <tr key={app.country + app.applicationNumber} className="border-t border-line">
                    <td className={td}>
                      <span className="mr-2 inline-block w-7 text-[12px] font-semibold text-ink/60">{app.country}</span>
                      <a href={link} {...newTab} className="font-medium underline decoration-black/20 underline-offset-4 hover:decoration-orange">
                        {app.applicationNumber.replace(/^[A-Z]{2}\s*/, "")}
                      </a>
                      {pub && <span className="ml-9 block text-[12px] text-mute">{pub}</span>}
                      {app.relation === "related" && <span className="ml-9 block text-[12px] text-mute">Related family member</span>}
                    </td>
                    <td className={td} style={{ color: TONE[app.status.tone] }}>
                      {app.status.label}
                      {app.flags.map((f) => (
                        <span key={f.kind} className="block text-[12px] text-[#A12F2F]">
                          {f.label}
                        </span>
                      ))}
                    </td>
                    <td className={td}>
                      <D iso={app.termEnd} today={today} />
                    </td>
                    <td className={td}>
                      <EpLink ep={ep} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-2 text-[12.5px] text-mute">Term = filing date + 20 years, before any extension.</p>
        </div>
      )}
      {failed.length > 0 && <p className="mt-2 text-[12.5px] text-mute">Not retrieved: {failed.map((f) => f.ep).join(", ")}</p>}
    </Block>
  );
}
