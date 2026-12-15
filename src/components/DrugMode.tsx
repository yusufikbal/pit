"use client";

import { Check, Globe2, Pill } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { addMonths, formatDate, todayIso } from "@/lib/dates";
import type { LibraryPatent, LibraryRecord, ProtectionValue } from "@/lib/library/model";
import { searchLibrary, type MatchKind, type SearchHit } from "@/lib/library/search";
import { patentEnd, patentTrLabel, protectionState, regionSummary } from "@/lib/library/status";
import type { DrugRegionPatents } from "@/lib/library/regions";
import type { LatinApplication, LatinTone } from "@/lib/latin/buildLatin";
import { euProtection, type EmaData } from "@/lib/ema/medicines";
import { canadaRegulatory, CIPO_PATENT_URL, type CanadaRegulatory, type HcRegisters } from "@/lib/canada/register";
import type { HcPatentRegister, ListedPatent } from "@/lib/canada/patentRegister";
import { exactEnd, filingDates, isCombination, moleculeInfo, patentTypeMap, restrictive } from "@/lib/library/entry";
import { PATENT_TYPE_LABEL, type PatentTypeInfo } from "@/lib/library/patentType";
import { forRouteGroup, recordRouteGroup, type RouteGroup } from "@/lib/library/productForm";
import { FutureRisks, type RiskInvention } from "./FutureRisks";
import { extensionCell, productCell, type FocusCell, type FocusInput } from "@/lib/library/focus";
import { AnswerCard, type AdvisorQuestion } from "./v3/AnswerCard";
import { CountryOverview, type Coverage } from "./v2/CountryOverview";
import { PatentsTable } from "./v2/PatentsTable";
import { sameIngredient } from "@/lib/library/search";
import type { MoleculeFind } from "@/lib/library/moleculeFinder";
import type { SpcCountry } from "@/lib/spc/fromLegal";
import { genericEntry, type EntryCase, type EntryRow, type Fact as EntryFact } from "@/lib/library/entry";
import { exclusivityLabel, usPatentUrl, type UsResult } from "@/lib/us/orangeBook";
import { Flag } from "./Flag";
import type { OrphanDesignation } from "@/lib/ema/orphan";
import { checkRecord, type LibraryIssue } from "@/lib/library/check";
import { IssueRow } from "./LibraryCheckPanel";
import { mriFirstAuthorisation, mriProductsFor, isGenericProduct, type MriData, type MriProduct } from "@/lib/mri/model";
import { LibraryPanel } from "./LibraryPanel";
import { OPS_ACTIVITY_EVENT } from "./UsageMeter";
import { useEma } from "./useEma";
import { useShared } from "./useShared";
import { inPage, newTab, pageUrl } from "./links";
import { useLibrary } from "./useLibrary";

export type DrugRegion = "ALL" | "TR" | "EU" | "US" | "CA" | "LA";
export const DRUG_REGIONS: DrugRegion[] = ["ALL", "TR", "EU", "US", "CA", "LA"];
type Area = Exclude<DrugRegion, "ALL">;
const AREAS: Area[] = ["TR", "EU", "US", "CA", "LA"];
const ROUTE_LABEL: Record<RouteGroup, string> = {
  oral: "Oral",
  injectable: "Injection",
  topical: "Topical",
  inhalation: "Inhalation",
  ophthalmic: "Ophthalmic",
  nasal: "Nasal",
  "rectal-vaginal": "Rectal / vaginal",
  transdermal: "Transdermal",
};
const AREA_KEY = "pit.drug.areas.v1";
const AREA_FLAG: Record<Area, string> = { TR: "TR", EU: "EU", US: "US", CA: "CA", LA: "BR" };

/** Regions picked for PIT Drug: from the address (?in=TR,EU), else this browser's last choice, else Türkiye + Europe. */
function initialAreas(region: DrugRegion): Area[] {
  try {
    const fromUrl = new URL(window.location.href).searchParams.get("in");
    if (fromUrl) {
      const list = AREAS.filter((a) => fromUrl.split(",").includes(a));
      if (list.length) return list;
    }
    if (region !== "ALL") return [region];
    const saved = JSON.parse(localStorage.getItem(AREA_KEY) ?? "null") as Area[] | null;
    if (Array.isArray(saved)) {
      const list = AREAS.filter((a) => saved.includes(a));
      if (list.length) return list;
    }
  } catch {
    /* storage or address not readable */
  }
  return ["TR", "EU"];
}
const REGION_LABEL: Record<DrugRegion, string> = {
  ALL: "Global",
  TR: "Türkiye",
  EU: "Europe",
  US: "United States",
  CA: "Canada",
  LA: "Latin America",
};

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
  onOpenRecord,
  openLibrary = false,
  targets,
  question,
}: {
  query: string;
  /** Title of the medicine whose page is open (several results: chosen from the list). */
  record: string | null;
  region: DrugRegion;
  onOpenRecord: (title: string) => void;
  openLibrary?: boolean;
  /** Countries chosen in the search shell (then the page has no picker of its own). */
  targets?: Area[];
  /** PIT Advisor: the question asked, answered above the overview. */
  question?: AdvisorQuestion;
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
  const [ownAreas, setAreas] = useState<Area[]>(["TR", "EU"]);
  useEffect(() => setAreas(initialAreas(region)), [region]);
  const areas = targets?.length ? targets : ownAreas;
  const toggleArea = (a: Area) => {
    const next = areas.includes(a) ? areas.filter((x) => x !== a) : AREAS.filter((x) => x === a || areas.includes(x));
    if (!next.length) return;
    setAreas(next);
    try {
      localStorage.setItem(AREA_KEY, JSON.stringify(next));
      const url = new URL(window.location.href);
      url.searchParams.set("in", next.join(","));
      url.searchParams.delete("region");
      window.history.replaceState(null, "", url);
    } catch {
      /* ignore */
    }
  };

  return (
    <div>
      <section className="border-b border-line bg-white">
        <div className="mx-auto max-w-6xl px-5 pt-5 pb-4 sm:px-8">
          <p className="flex items-center gap-1.5 text-[11.5px] font-semibold tracking-[0.08em] text-mute uppercase">
            <Pill className="size-3.5" aria-hidden />
            {question ? "PIT Advisor" : "PIT Drug Search"}
          </p>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-[24px] leading-tight font-semibold tracking-[-0.01em] text-ink">{record ? record.title : query || "Drug patent library"}</h1>
            {record && (
              <span className="text-[13.5px] text-mute">
                {record.ingredients.join(" + ")}
                {recordRouteGroup(record) ? ` · ${ROUTE_LABEL[recordRouteGroup(record)!]}` : " · dosage form not stated"} · Excel row {record.row}
              </span>
            )}
          </div>
          {record && hits.length > 1 && (
            <a
              href={pageUrl.drug(query)}
              onClick={inPage(() => onOpenRecord(""))}
              className="mt-1 inline-block text-[13px] text-orange-text underline-offset-4 hover:underline"
            >
              ← {hits.length} results for “{query}”
            </a>
          )}
          {record && !targets && (
            <div className="mt-3">
              <RegionPicker selected={areas} onToggle={toggleArea} />
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 py-6 sm:px-8">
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
          <RecordPage
            key={record.id}
            record={record}
            areas={areas}
            question={question}
            patents={patentHit?.patents}
            components={
              isCombination(record)
                ? (lib.library?.records ?? []).filter((c) => !isCombination(c) && record.ingredients.some((i) => sameIngredient(i, c.ingredients[0] ?? "")))
                : []
            }
          />
        ) : (
          lib.library &&
          query && <ResultList hits={hits} query={query} onOpen={onOpenRecord} />
        )}
        {lib.library && !query && !record && <p className="text-[14px] text-mute">Enter an active ingredient or combination in the search field.</p>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Result list                                                         */
/* ------------------------------------------------------------------ */

function ResultList({ hits, query, onOpen }: { hits: SearchHit[]; query: string; onOpen: (title: string) => void }) {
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
                    href={pageUrl.drug(query, h.record.title)}
                    onClick={inPage(() => onOpen(h.record.title))}
                    className="group relative flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-4 transition-colors hover:bg-[linear-gradient(90deg,#fff6ee_0%,#ffffff_70%)] sm:px-6"
                  >
                    <span aria-hidden className="absolute inset-y-2 left-0 w-[3px] origin-center scale-y-0 rounded-full bg-orange transition-transform duration-300 group-hover:scale-y-100" />
                    <span className="text-[16.5px] font-medium text-ink transition-colors group-hover:text-orange-text">{h.record.title}</span>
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

/** Regions to show and load; only the picked ones are requested from the sources. */
function RegionPicker({ selected, onToggle }: { selected: Area[]; onToggle: (a: Area) => void }) {
  return (
    <fieldset className="flex flex-wrap items-center gap-2">
      <legend className="sr-only">Countries</legend>
      <span className="mr-1 text-[12px] font-medium text-mute" aria-hidden>Countries</span>
      <div className="flex flex-wrap gap-1.5">
        {AREAS.map((a) => {
          const on = selected.includes(a);
          return (
            <label
              key={a}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] border px-2.5 py-1 text-[13px] font-medium transition-colors ${
                on ? "border-orange bg-orange-50 text-ink" : "border-line bg-white text-mute hover:border-ink/30 hover:text-ink"
              }`}
            >
              <input type="checkbox" checked={on} onChange={() => onToggle(a)} className="sr-only" />
              <span className={`grid size-3.5 place-items-center rounded-[3px] ${on ? "bg-orange text-white" : "border border-line"}`} aria-hidden>
                {on && <Check className="size-3" strokeWidth={3} />}
              </span>
              {a === "LA" ? null : <Flag code={AREA_FLAG[a]} />}
              {REGION_LABEL[a]}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function RecordPage({
  record: r,
  areas,
  question,
  patents,
  components,
}: {
  record: LibraryRecord;
  areas: Area[];
  question?: AdvisorQuestion;
  patents?: LibraryPatent[];
  components: LibraryRecord[];
}) {
  const today = todayIso();
  const [showText, setShowText] = useState(false);
  const has = (a: Area) => areas.includes(a);
  const list = patents ?? r.patents;
  // What each named patent protects, read from its first claim: the molecule patent claims the compound.
  const libEps = useMemo(() => [...new Set(r.patents.map((p) => p.ep).filter((x): x is string => !!x))].slice(0, 20), [r.patents]);
  const typesRes = useShared<PatentTypeInfo[]>(libEps.length ? `/api/patent-types?eps=${encodeURIComponent(libEps.join(","))}` : null);
  const typesReady = !libEps.length || typesRes.loaded;
  const types = useMemo(() => patentTypeMap(typesRes.data), [typesRes.data]);
  const info = useMemo(() => moleculeInfo(r, types), [r, types]);
  const own = info.patent;
  // The library gives only the molecule patent's date: PIT looks for its number (Orange Book, Health Canada, EPO family).
  const found = useShared<MoleculeFind>(own || !typesReady ? null : `/api/molecule-patent?title=${encodeURIComponent(r.title)}`);
  const foundEp = !own && found.data?.ep && found.data.confidence !== "low" ? found.data.ep : null;
  const molReady = typesReady && (!!own || found.loaded);
  const eps = useMemo(
    () => [...new Set([...r.patents.map((p) => p.ep).filter((x): x is string => !!x), ...(foundEp ? [foundEp] : [])])],
    [r.patents, foundEp],
  );
  // Family data serves every region (exact patent ends for Türkiye and Europe too); it is cached on the server.
  const needsFamily = molReady && eps.length > 0;
  const family = useShared<DrugRegionPatents[]>(needsFamily ? `/api/drug-regions?eps=${encodeURIComponent(eps.join(","))}` : null);
  useEffect(() => {
    if (family.data) window.dispatchEvent(new Event(OPS_ACTIVITY_EVENT));
  }, [family.data]);
  const ingredientsParam = encodeURIComponent(r.ingredients.join(","));
  const ema = useEma(has("EU"));
  const mriShared = useShared<MriData | null>(has("EU") ? `/api/mri?ingredients=${encodeURIComponent(r.ingredients.join(","))}` : null);
  // After an MRI export is uploaded on this page, its fresh data replaces the shared copy.
  const [mriFresh, setMriFresh] = useState<MriData | null>(null);
  const mri = { ...mriShared, data: mriFresh ?? mriShared.data };
  const orphanDesignations = useShared<OrphanDesignation[]>(has("EU") ? `/api/ema-orphan?ingredients=${encodeURIComponent(r.ingredients.join(","))}` : null);
  const hc = useShared<HcRegisters>(has("CA") ? "/api/canada-register" : null);
  const hcReg = useShared<{ meta: HcPatentRegister["meta"]; patents: ListedPatent[] } | null>(has("CA") ? `/api/hc-patents?ingredients=${ingredientsParam}` : null);
  const us = useShared<UsResult>(has("US") ? `/api/us?ingredients=${ingredientsParam}` : null);
  const canada = useMemo(() => (hc.data ? canadaRegulatory(r.ingredients, hc.data) : null), [hc.data, r.ingredients]);
  const eu = useMemo(() => (ema.data ? euProtection(r.ingredients, ema.data) : null), [ema.data, r.ingredients]);
  const mriProducts = useMemo(() => mriProductsFor(r.ingredients, mri.data ?? null), [mri.data, r.ingredients]);
  const mriFirst = useMemo(() => mriFirstAuthorisation(mriProducts), [mriProducts]);
  const entry = useMemo(
    () =>
      genericEntry({
        record: r,
        today,
        regions: areas,
        ema: eu,
        mriFirst,
        family: family.data,
        canada,
        canadaFreshness: hc.data ? { source: hc.data.source, asOf: hc.data.innovativeDrugs.asOf } : null,
        hcPatents: hcReg.data?.patents ?? null,
        us: us.data,
        foundMolecule: foundEp ? { ep: foundEp, via: found.data?.via ?? null, confidence: found.data?.confidence ?? "" } : null,
        components,
        types,
      }),
    [r, today, areas, eu, mriFirst, family.data, canada, hc.data, hcReg.data, us.data, foundEp, found.data, components, types],
  );
  const spcByEp = useMemo(() => new Map((family.data ?? []).map((f) => [f.ep, f.spc])), [family.data]);
  // Result view (kept in the address so a link opens the same view).
  const [tab, setTab] = useState<"overview" | "patents" | "risks">(() => {
    if (typeof window === "undefined") return "overview";
    const t = new URL(window.location.href).searchParams.get("tab");
    return t === "patents" || t === "risks" ? t : "overview";
  });
  const selectTab = (t: "overview" | "patents" | "risks") => {
    setTab(t);
    try {
      const url = new URL(window.location.href);
      if (t === "overview") url.searchParams.delete("tab");
      else url.searchParams.set("tab", t);
      window.history.replaceState(window.history.state, "", url);
    } catch {
      /* ignore */
    }
  };
  // Research coverage per country: which sources were checked, which are not available to PIT.
  const coverage = useMemo<Record<string, Coverage>>(() => {
    const out: Record<string, Coverage> = {};
    const famOk = !!family.data && !family.data.some((f) => f.error);
    const famFailed = !!family.error || !!family.data?.some((f) => f.error && !/No family data/.test(f.error));
    const fam = family.data ? (famOk ? "EPO patent families (INPADOC)" : "EPO patent families (partly)") : null;
    for (const row of entry) {
      const checked: string[] = [];
      const missing: string[] = [];
      let label: Coverage["label"];
      if (row.key === "TR") {
        checked.push("Patent library");
        if (fam) checked.push(fam);
        missing.push("TÜRKPATENT register (no automated access)");
        label = fam ? "Partial coverage" : "Limited coverage";
      } else if (row.key === "EU") {
        checked.push("Patent library");
        if (fam) checked.push(fam, "SPC grants (INPADOC events)");
        if (eu) checked.push("EMA medicines data");
        if (mri.data) checked.push("Uploaded MRI exports");
        missing.push("National SPC registers");
        label = fam && eu ? "Multiple sources checked" : "Partial coverage";
      } else if (row.key === "US") {
        if (us.data) checked.push("FDA Orange Book");
        if (fam) checked.push(fam);
        missing.push("USPTO PTA / PTE", "Patents not listed in the Orange Book");
        label = us.error ? "Source unavailable" : us.data && fam ? "Partial coverage" : "Limited coverage";
      } else if (row.key === "CA") {
        if (hc.data) checked.push(hc.data.source === "live" ? "Health Canada registers (live)" : "Health Canada registers (PIT copy)");
        if (hcReg.data) checked.push("Health Canada Patent Register");
        if (fam) checked.push(fam);
        missing.push("CIPO register");
        label = hc.data && hcReg.data && fam ? (hc.data.source === "live" ? "Multiple sources checked" : "Partial coverage") : "Limited coverage";
      } else {
        if (fam) checked.push(fam);
        missing.push("National patent register", "Regulatory data protection register");
        label = "Limited coverage";
      }
      if (famFailed) label = "Source unavailable";
      else if (row.molecule.state === "unknown" && row.molecule.source.startsWith("Review")) label = "Review required";
      out[row.key] = { label, checked, missing };
    }
    return out;
  }, [entry, family.data, family.error, eu, mri.data, us.data, us.error, hc.data, hcReg.data]);
  // SPC / extension and product on the market, per country row.
  const focus = useMemo(() => {
    const usForm = us.data ? forRouteGroup(us.data, recordRouteGroup(r)) : null;
    const out: Record<string, { extension: FocusCell; product: FocusCell }> = {};
    for (const row of entry) {
      const x: FocusInput = {
        key: row.key,
        today,
        moleculeEp: info.patent?.ep ?? foundEp,
        spcByEp: family.data ? spcByEp : null,
        familyFailed: !!family.error,
        ema: { data: eu, loaded: !!ema.data || !!ema.error, failed: !!ema.error },
        mri: mriProducts,
        mriFirst: mriFirst?.product ?? null,
        us: { data: usForm, failed: !!us.error },
        canada: { data: canada, listed: hcReg.data?.patents ?? (hcReg.loaded ? [] : null), failed: !!hc.error, asOf: hc.data?.csp.asOf ?? null, live: hc.data?.source === "live" },
      };
      out[row.key] = { extension: extensionCell(x), product: productCell(x) };
    }
    return out;
  }, [entry, today, info.patent, foundEp, family.data, family.error, spcByEp, eu, ema.data, ema.error, mriProducts, mriFirst, us.data, us.error, r, canada, hcReg.data, hcReg.loaded, hc.error, hc.data]);
  // Inventions whose future rights matter: the molecule patent and the library's restrictive patents.
  const riskInventions = useMemo<RiskInvention[]>(() => {
    const mol = info.patent ?? (foundEp ? r.patents.find((p) => p.ep && p.ep.replace(/[A-Z]\d?$/, "") === foundEp.replace(/[A-Z]\d?$/, "")) ?? null : null);
    const list: RiskInvention[] = [];
    if (mol?.ep) list.push({ patent: mol, role: "Molecule" });
    else if (foundEp)
      list.push({
        patent: { ep: foundEp, tr: null, wo: null, tr_validity: "unknown", expiry: { text: null, year: null, date: null, tr: null, eu: null, spc: false }, flag: null, subject: "Molecule (identified by PIT)", line: "" },
        role: "Molecule",
      });
    for (const p of r.patents) if (p.ep && p !== mol && restrictive(p)) list.push({ patent: p, role: "Restrictive" });
    return list;
  }, [info.patent, foundEp, r.patents]);
  // The library's dates against the official data loaded for this page (EPO families, EMA, MRI).
  const check = useMemo(
    () =>
      family.data || eu ? checkRecord({ record: r, today, family: family.data ?? null, ema: eu, mriFirst, foundMolecule: foundEp, types: typesRes.data }) : null,
    [r, today, family.data, eu, mriFirst, foundEp, typesRes.data],
  );
  const loading =
    !molReady ||
    (needsFamily && !family.data && !family.error) ||
    (has("US") && !us.data && !us.error) ||
    (has("CA") && ((!hc.data && !hc.error) || !hcReg.loaded)) ||
    (has("EU") && !ema.data && !ema.error);

  return (
    <div className="space-y-5">
      {question && <AnswerCard question={question} rows={entry} focus={focus} today={today} loading={loading} moleculeLabel={info.kind === "combination" ? "combination patent" : "molecule patent"} />}
      {!loading && check && check.issues.length > 0 && <LibraryCheckNotice issues={check.issues} />}

      <div role="tablist" aria-label="Result views" className="flex gap-1 border-b border-line">
        {(
          [
            ["overview", "Overview"],
            ["patents", "Patents"],
            ["risks", "Future risks"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={tab === k}
            onClick={() => selectTab(k)}
            className={`-mb-px border-b-2 px-3 py-2 text-[14px] font-medium ${tab === k ? "border-orange text-ink" : "border-transparent text-mute hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <CountryOverview
          rows={entry}
          today={today}
          loading={loading}
          coverage={coverage}
          moleculeLabel={info.kind === "combination" ? "Combination patent" : "Molecule patent"}
          focus={focus}
          notes={
            has("LA") && !loading && !entry.some((e) => e.key.startsWith("LA-"))
              ? [
                  family.data
                    ? "Latin America: no member of these patent families found in the EPO data (national registers not searched). Open filing routes: see Future risks."
                    : "Latin America: patent families not loaded.",
                ]
              : []
          }
          detailed={
            <>
              <FactsTable rows={entry} today={today} loading={loading} moleculeLabel={info.kind === "combination" ? "Combination patent" : "Molecule patent"} />
              <EstimateTable rows={entry} today={today} loading={loading} />
            </>
          }
        />
      )}

      {tab === "risks" && (
        <FutureRisks
          family={family.data}
          inventions={riskInventions}
          areas={areas}
          today={today}
          loading={!molReady || (needsFamily && !family.data && !family.error)}
        />
      )}

      {tab === "patents" && (
        <PatentsTable
          library={list}
          molecule={info.patent}
          types={typesRes.data}
          us={has("US") && us.data ? forRouteGroup(us.data, recordRouteGroup(r)) : null}
          hc={has("CA") ? (hcReg.data?.patents ?? null) : null}
          filings={filingDates(family.data)}
          today={today}
        />
      )}

      {tab === "patents" && (
      <details className="rounded-[6px] border border-line bg-white">
        <summary className="cursor-pointer px-4 py-2.5 text-[13.5px] font-medium text-ink">Source tables (library, Orange Book, Health Canada, EPO families)</summary>
        <div className="border-t border-line p-4">
      <PatentSources
        record={r}
        list={list}
        areas={areas}
        family={family}
        hasEps={eps.length > 0}
        spcByEp={spcByEp}
        us={us}
        hcReg={hcReg}
        today={today}
        found={!own ? found : null}
        types={typesRes.data}
      />
        </div>
      </details>
      )}

      {tab === "overview" && (
      <details className="rounded-[6px] border border-line bg-white">
        <summary className="cursor-pointer px-4 py-2.5 text-[13.5px] font-medium text-ink">Regulatory details (EMA, MRI, Orange Book, Health Canada)</summary>
      <section className="space-y-3 border-t border-line p-4">
        {has("EU") && (
          <Fold title="Europe" source="EMA medicines data · uploaded MRI exports">
            <div className="space-y-8">
              <EuRegulatory record={r} ema={ema} today={today} designations={orphanDesignations} />
              <MriBlock
                products={mriProducts}
                first={mriFirst?.product ?? null}
                uploaded={!!mri.data}
                today={today}
                record={r}
                onUploaded={(data) => setMriFresh(data)}
              />
            </div>
          </Fold>
        )}
        {has("US") && (
          <Fold title="United States" source="FDA Orange Book (openFDA API)">
            <UsRegulatory us={us} today={today} />
          </Fold>
        )}
        {has("CA") && (
          <Fold title="Canada" source="Health Canada · Register of Innovative Drugs, CSP register">
            <CanadaDataProtection canada={canada} error={hc.error} hc={hc.data} today={today} />
          </Fold>
        )}
        {has("LA") && <p className="text-[13.5px] text-mute">Latin America: no public data protection register.</p>}
        {has("TR") && r.earliestLaunch.kind !== "empty" && (
          <p className="text-[14px]">
            <span className="text-mute">Türkiye · earliest launch (library): </span>
            <Protection v={r.earliestLaunch} today={today} />
          </p>
        )}
        {r.remarks.length > 0 && (
          <ul className="space-y-1 pt-2 text-[13.5px] text-ink/80">
            {r.remarks.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        )}
      </section>

      </details>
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

/** A collapsible group with its data source named. */
function Fold({ title, source, children }: { title: string; source: string; children: ReactNode }) {
  return (
    <details className="group rounded-[10px] border border-line bg-white open:shadow-[0_8px_30px_-18px_rgba(0,0,0,0.25)]">
      <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-2 px-5 py-3.5 sm:px-6">
        <span className="text-[16px] font-medium text-ink">
          <span aria-hidden className="mr-2 inline-block text-[11px] text-mute transition-transform group-open:rotate-90">▶</span>
          {title}
        </span>
        <span className="text-[12.5px] text-mute">Data source: {source}</span>
      </summary>
      <div className="border-t border-line px-5 py-5 sm:px-6">{children}</div>
    </details>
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

/* ---------------- Generic entry ---------------- */

function EntryDate({ c, today }: { c: EntryCase; today: string }) {
  if (c.unknown) return <span className="font-medium text-[#8a5a00]">Assessment incomplete</span>;
  // Ended protections are not a market-entry conclusion: no "Now".
  if (!c.date) return <span className="font-medium text-ink">{c.none ? "None on record" : "Ended"}</span>;
  if (/^\d{4}$/.test(c.date)) return <span className="font-semibold text-orange-text tabular">{c.date}</span>;
  return <D iso={c.date} today={today} />;
}

function FactCell({ f, today }: { f: EntryFact; today: string }) {
  return (
    <>
      {f.state === "date" && f.date ? (
        /^\d{4}$/.test(f.date) ? (
          <span className={`tabular ${f.date >= today.slice(0, 4) ? "text-ink" : "text-mute"}`}>{f.date}</span>
        ) : (
          <span className={`tabular ${f.date >= today ? "text-ink" : "text-mute"}`}>{formatDate(f.date)}</span>
        )
      ) : f.state === "ended" ? (
        <span className="text-mute">Ended</span>
      ) : (
        <span className="text-mute">—</span>
      )}
      <span className="block text-[12px] leading-snug text-mute">{f.source}</span>
    </>
  );
}

function AreaCell({ e }: { e: EntryRow }) {
  return (
    <td className={`${td} font-medium`}>
      <span className="inline-flex items-center gap-2">
        <Flag code={e.country} title={e.label} />
        {e.label}
      </span>
    </td>
  );
}

function TableCard({ title, note, loading, children }: { title: string; note?: ReactNode; loading: boolean; children: ReactNode }) {
  return (
    <section className="pit-rise">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[20px] font-medium tracking-[-0.01em] text-ink">{title}</h2>
        {loading && (
          <span className="inline-flex items-center gap-2 text-[12.5px] text-mute">
            <span className="size-3 animate-spin rounded-full border-2 border-orange/25 border-t-orange" aria-hidden />
            Loading sources…
          </span>
        )}
      </div>
      <div className="mt-3 overflow-x-auto rounded-[12px] border border-line bg-white">{children}</div>
      {note && <p className="mt-2 text-[12.5px] text-mute">{note}</p>}
    </section>
  );
}

/** Table 1: the molecule patent and data protection per region, each with its source. */
function FactsTable({ rows, today, loading, moleculeLabel }: { rows: EntryRow[]; today: string; loading: boolean; moleculeLabel: string }) {
  const hasMarket = rows.some((e) => e.marketProtection);
  return (
    <TableCard title={`${moleculeLabel} & regulatory protection`} loading={loading}>
      <table className="w-full min-w-[760px] text-left text-[14px]">
        <thead>
          <tr className="bg-sand/50">
            <th className={`${th} w-[170px] px-5 pt-3 sm:px-6`}></th>
            <th className={`${th} pt-3`}>{moleculeLabel}</th>
            <th className={`${th} pt-3`}>Data protection</th>
            {hasMarket && <th className={`${th} pt-3`}>Market protection · orphan exclusivity</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <tr key={e.key} className="border-t border-line align-top [&>td:first-child]:pl-5 sm:[&>td:first-child]:pl-6">
              <AreaCell e={e} />
              <td className={td}>
                <FactCell f={e.molecule} today={today} />
              </td>
              <td className={td}>
                <FactCell f={e.dataProtection} today={today} />
              </td>
              {hasMarket && (
                <td className={td}>
                  {e.marketProtection ? (
                    <>
                      <FactCell f={e.marketProtection} today={today} />
                      {e.orphan && e.orphan.state === "date" && (
                        <div className="mt-1.5 border-t border-line pt-1.5">
                          <FactCell f={e.orphan} today={today} />
                        </div>
                      )}
                    </>
                  ) : (
                    <span className="text-[12.5px] text-mute" title="This country's model has no separate market protection">
                      Not a separate protection here
                    </span>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </TableCard>
  );
}

/** Table 2: PIT Estimate — best and worst case of generic entry. */
function EstimateTable({ rows, today, loading }: { rows: EntryRow[]; today: string; loading: boolean }) {
  const scenario = (c: EntryCase | null, empty: string) =>
    c ? (
      <>
        <EntryDate c={c} today={today} />
        <span className="block max-w-[300px] text-[12px] leading-snug text-mute">{c.reason}</span>
      </>
    ) : (
      <span className="text-[12.5px] text-mute">{empty}</span>
    );
  return (
    <TableCard
      title="PIT Estimate · generic entry"
      loading={loading}
      note={
        <>
          Best case: the later of the molecule patent and data protection. Worst case: confirmed rights only (granted, validated, or listed in
          an official patent register). Pending applications, open filing routes and unresolved rights are separate scenarios, never part of
          the worst case. Patents the library marks out of scope are left out; paediatric extensions are not included.
        </>
      }
    >
      <table className="w-full min-w-[860px] text-left text-[14px]">
        <thead>
          <tr className="bg-[linear-gradient(90deg,#fff6ee,#ffffff)]">
            <th className={`${th} w-[170px] px-5 pt-3 sm:px-6`}></th>
            <th className={`${th} pt-3`}>Best case</th>
            <th className={`${th} pt-3`}>Worst case · confirmed</th>
            <th className={`${th} pt-3`}>Pending applications</th>
            <th className={`${th} pt-3`}>Future entry</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <Fragment key={e.key}>
              <tr className="border-t border-line align-top [&>td:first-child]:pl-5 sm:[&>td:first-child]:pl-6">
                <AreaCell e={e} />
                <td className={td}>
                  <EntryDate c={e.best} today={today} />
                  <span className="block text-[12px] leading-snug text-mute">{e.best.reason}</span>
                </td>
                <td className={td}>
                  <EntryDate c={e.worst} today={today} />
                  <span className="block max-w-[300px] text-[12px] leading-snug text-mute">{e.worst.reason}</span>
                </td>
                <td className={td}>{scenario(e.pending, "None found")}</td>
                <td className={td}>{scenario(e.future, "None found")}</td>
              </tr>
              {e.unresolved.length > 0 && (
                <tr className="align-top">
                  <td></td>
                  <td colSpan={4} className="pb-3 pr-4">
                    <details className="text-[12.5px] text-[#8a5a00]">
                      <summary className="cursor-pointer">Unresolved: {e.unresolved.length} right(s) not placed — review required</summary>
                      <ul className="mt-1 list-disc pl-5 text-mute">
                        {e.unresolved.map((u, i) => (
                          <li key={i}>{u}</li>
                        ))}
                      </ul>
                    </details>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </TableCard>
  );
}

/* ---------------- Türkiye / Europe (library) ---------------- */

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

/** Opens a number in PIT's Global Patent Search (new tab): EP, WO and national numbers. */
function SearchLink({ number }: { number: string }) {
  return (
    <a
      href={pageUrl.global(number.replace(/\s+/g, ""))}
      {...newTab}
      title="Open in Global Patent Search (new tab)"
      className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11.5px] font-medium text-mute transition-colors hover:border-orange hover:text-orange-text"
    >
      <Globe2 className="size-3" aria-hidden />
      Search
    </a>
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

function SpcFlags({ list }: { list: SpcCountry[] }) {
  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
      <span className="rounded-[4px] bg-ink px-1.5 py-[1px] text-[10.5px] font-semibold tracking-[0.06em] text-white">SPC</span>
      {list.map((c) => (
        <Flag
          key={c.country}
          code={c.country}
          dim={c.state === "ended"}
          title={`${c.country}: SPC granted${c.grantedOn ? ` ${formatDate(c.grantedOn)}` : ""}${c.state === "ended" ? `, ended${c.endedOn ? ` ${formatDate(c.endedOn)}` : ""}` : ""}${c.expires ? `, expires ${formatDate(c.expires)}` : ""}${c.product ? ` · ${c.product}` : ""}`}
        />
      ))}
    </span>
  );
}

type SourceKey = "library" | "ob" | "hc" | "family";

/** Patents by source: the library, the FDA Orange Book, the Health Canada Patent Register and the EPO families. */
function PatentSources({
  record: r,
  list,
  areas,
  family,
  hasEps,
  spcByEp,
  us,
  hcReg,
  today,
  found,
  types,
}: {
  found: { data: MoleculeFind | null; loaded: boolean } | null;
  types: PatentTypeInfo[] | null;
  record: LibraryRecord;
  list: LibraryPatent[];
  areas: Area[];
  family: { data: DrugRegionPatents[] | null; error: string | null };
  hasEps: boolean;
  spcByEp: Map<string, SpcCountry[]>;
  us: { data: UsResult | null; error: string | null };
  hcReg: { data: { meta: HcPatentRegister["meta"]; patents: ListedPatent[] } | null; error: string | null; loaded: boolean };
  today: string;
}) {
  const familyAreas = areas.filter((a): a is "US" | "CA" | "LA" => a === "US" || a === "CA" || a === "LA");
  const tabs: { key: SourceKey; label: string; count: number | null }[] = [
    { key: "library", label: "Patent library", count: list.length },
    ...(areas.includes("US") ? [{ key: "ob" as const, label: "FDA Orange Book", count: us.data ? us.data.patents.length : null }] : []),
    ...(areas.includes("CA") ? [{ key: "hc" as const, label: "Health Canada Patent Register", count: hcReg.data ? hcReg.data.patents.length : null }] : []),
    ...(familyAreas.length ? [{ key: "family" as const, label: "EPO patent families", count: null }] : []),
  ];
  const [tab, setTab] = useState<SourceKey>("library");
  const active = tabs.some((t) => t.key === tab) ? tab : "library";
  return (
    <section>
      <h2 className="text-[20px] font-medium tracking-[-0.01em] text-ink">Patents</h2>
      <div role="tablist" aria-label="Patent sources" className="mt-3 flex flex-wrap gap-1.5 border-b border-line">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={active === t.key}
            onClick={() => setTab(t.key)}
            className={`-mb-px border-b-2 px-3 py-2 text-[14px] font-medium transition-colors ${
              active === t.key ? "border-orange text-ink" : "border-transparent text-mute hover:text-ink"
            }`}
          >
            {t.label}
            {t.count !== null && <span className="ml-1.5 text-[12px] text-mute">{t.count}</span>}
          </button>
        ))}
      </div>
      <div key={active} className="pit-swap pt-4">
        {active === "library" && (
          <LibraryPatents
            record={r}
            list={list}
            areas={areas}
            spcByEp={spcByEp}
            spcLoading={hasEps && areas.includes("EU") && !family.data && !family.error}
            found={found}
            filings={filingDates(family.data)}
            types={types}
          />
        )}
        {active === "ob" && <ObPatents us={us} today={today} group={recordRouteGroup(r)} />}
        {active === "hc" && <HcRegisterPatents reg={hcReg} today={today} />}
        {active === "family" && <FamilyPatents areas={familyAreas} family={family} hasEps={hasEps} today={today} />}
      </div>
    </section>
  );
}

function SourceNote({ children }: { children: ReactNode }) {
  return <p className="mb-3 text-[12.5px] text-mute">Data source: {children}</p>;
}

function LibraryPatents({
  record,
  list,
  areas,
  spcByEp,
  spcLoading,
  found,
  filings,
  types,
}: {
  record: LibraryRecord;
  list: LibraryPatent[];
  areas: Area[];
  spcByEp: Map<string, SpcCountry[]>;
  spcLoading: boolean;
  found: { data: MoleculeFind | null; loaded: boolean } | null;
  filings: Map<string, string>;
  types: PatentTypeInfo[] | null;
}) {
  const info = moleculeInfo(record, patentTypeMap(types));
  const own = info.patent;
  const claimOf = (ep: string | null) => (ep ? types?.find((t) => t.ep.replace(/[A-Z]\d?$/, "") === ep.replace(/[A-Z]\d?$/, "")) : undefined);
  const f = found?.data?.ep && found.data.confidence !== "low" ? found.data : null;
  const strip = (n: string) => n.replace(/[A-Z]\d?$/, "");
  const inList = f ? list.find((p) => p.ep && strip(p.ep) === strip(f.ep!)) : undefined;
  const mol = own ?? inList ?? null;
  const showTr = areas.includes("TR");
  return (
    <>
      <SourceNote>
        PIT patent library (uploaded Excel){areas.includes("EU") ? " · SPC grants from EPO INPADOC legal events" : ""}
        {spcLoading && <span className="ml-2 animate-pulse">· checking SPCs…</span>}
      </SourceNote>
      {found && !found.loaded && <p className="mb-3 animate-pulse text-[13px] text-mute">Looking for the molecule patent (Orange Book, Health Canada, EPO families)…</p>}
      {found?.loaded && (
        <MoleculeFound find={found.data} inList={!!inList} />
      )}
      {list.length === 0 ? (
        <p className="text-[14px] text-mute">No patent in the library.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[14px]">
            <thead>
              <tr>
                <th className={th}>Patent</th>
                {showTr && <th className={th}>Türkiye</th>}
                <th className={th}>Ends</th>
                <th className={th}>Subject</th>
                <th className={th} title="What claim 1 protects (EPO full text)">Claim 1</th>
                <th className={th}>Role</th>
              </tr>
            </thead>
            <tbody>
              {list.map((p, i) => {
                const exact = exactEnd(patentEnd(p, showTr && !areas.includes("EU") ? "TR" : "EU"), p, filings);
                const end = exact.end;
                const year = end ? Number(/\d{4}/.exec(end)?.[0]) : null;
                const dim = (!!year && year < new Date().getFullYear()) || (!!p.flag && p.flag !== "revoked-appeal");
                const spc = p.ep && areas.includes("EU") ? spcByEp.get(p.ep) : undefined;
                const claim = claimOf(p.ep);
                const role =
                  p === mol
                    ? own
                      ? `${info.label}${info.source === "date" ? " · matched to the date by PIT" : info.source === "claims" ? " · claim 1, by PIT" : ""}`
                      : "Molecule patent · identified by PIT"
                    : p === info.rejected?.patent
                      ? "Named as molecule patent, claim 1 is not"
                      : restrictive(p)
                        ? "Restrictive"
                        : "Not restrictive (library)";
                return (
                  <tr key={`${p.ep ?? p.tr ?? p.wo}-${i}`} className={`border-t border-line align-top transition-colors hover:bg-sand/40 ${dim ? "text-ink/55" : "text-ink"}`}>
                    <td className={`${td} whitespace-nowrap`}>
                      <span className="flex items-center gap-2">
                        {p.ep ? <EpLink ep={p.ep} /> : <span className="font-medium">{p.wo ?? p.tr}</span>}
                        {(p.ep ?? p.wo) && <SearchLink number={(p.ep ?? p.wo)!} />}
                      </span>
                      {p.tr && p.ep && <span className="block text-[12px] text-mute">{p.tr}</span>}
                      {spc && spc.length > 0 && <SpcFlags list={spc} />}
                    </td>
                    {showTr && (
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
                      {exact.exact && !p.flag && <span className="block text-[11.5px] text-mute" title="Library gives the year; the date is the EP filing date + 20 years">filing + 20 y</span>}
                      {p.flag === "revoked-appeal" && <span className="block text-[12px] font-medium text-[#A12F2F]">{FLAG[p.flag]}</span>}
                    </td>
                    <td className="py-2.5 pr-4">{p.subject ?? "—"}</td>
                    <td className={`${td} text-[12.5px] whitespace-nowrap`} title={claim?.claim ?? claim?.note ?? undefined}>
                      {!p.ep ? "—" : !types ? <span className="animate-pulse text-mute">…</span> : (
                        <span className={claim?.type === "compound" ? "font-medium text-ink" : claim?.type === "unknown" || !claim ? "text-mute" : "text-ink"}>
                          {PATENT_TYPE_LABEL[claim?.type ?? "unknown"]}
                        </span>
                      )}
                    </td>
                    <td className={`${td} text-[12.5px] whitespace-nowrap ${p === mol ? "font-semibold text-orange-text" : p === info.rejected?.patent ? "font-medium text-[#A12F2F]" : "text-mute"}`}>{role}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function ObPatents({ us: usAll, today, group }: { us: { data: UsResult | null; error: string | null }; today: string; group: RouteGroup | null }) {
  const filtered = usAll.data ? forRouteGroup(usAll.data, group) : null;
  const us = { ...usAll, data: filtered };
  return (
    <>
      <SourceNote>
        FDA Orange Book via the openFDA API{us.data?.updated ? ` · updated ${formatDate(us.data.updated)}` : ""} · patents listed for products with
        exactly these ingredients (paediatric listings not shown)
      </SourceNote>
      {filtered && filtered.excluded.length > 0 && (
        <p className="mb-3 text-[12.5px] text-mute">Other dosage forms left out: {filtered.excluded.join(" · ")}</p>
      )}
      {us.error ? (
        <p className="text-[14px] text-[#A12F2F]">{us.error}</p>
      ) : !us.data ? (
        <p className="animate-pulse text-[14px] text-mute">Loading the Orange Book…</p>
      ) : !us.data.patents.length ? (
        <p className="text-[14px] text-mute">{us.data.products.length ? "No patent listed." : "No FDA-approved product with exactly these active ingredients."}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-[14px]">
            <thead>
              <tr>
                <th className={th}>Patent</th>
                <th className={th}>Type</th>
                <th className={th}>Expires</th>
              </tr>
            </thead>
            <tbody>
              {us.data.patents.map((p) => (
                <tr key={p.number} className="border-t border-line align-top transition-colors hover:bg-sand/40">
                  <td className={td}>
                    <span className="flex items-center gap-2">
                      <a href={usPatentUrl(p.number)} {...newTab} className="font-medium underline decoration-black/20 underline-offset-4 hover:decoration-orange">
                        US {p.number}
                      </a>
                      <SearchLink number={`US${p.number}`} />
                    </span>
                  </td>
                  <td className={`${td} text-[13.5px]`}>{[p.substance && "Molecule", p.product && "Product", p.uses.length > 0 && "Use"].filter(Boolean).join(" · ") || "—"}</td>
                  <td className={td}>
                    <D iso={p.expires} today={today} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function HcRegisterPatents({
  reg,
  today,
}: {
  reg: { data: { meta: HcPatentRegister["meta"]; patents: ListedPatent[] } | null; error: string | null; loaded: boolean };
  today: string;
}) {
  return (
    <>
      <SourceNote>
        Health Canada Patent Register (Patent.zip uploaded on{" "}
        <a href="/uploads" className="underline underline-offset-4 hover:text-ink">
          Uploads
        </a>
        {reg.data ? `, ${formatDate(reg.data.meta.updatedAt.slice(0, 10))}` : ""}) · patents listed for products with exactly these ingredients
      </SourceNote>
      {reg.error ? (
        <p className="text-[14px] text-[#A12F2F]">{reg.error}</p>
      ) : !reg.loaded ? (
        <p className="animate-pulse text-[14px] text-mute">Loading…</p>
      ) : !reg.data ? (
        <p className="text-[14px] text-mute">The Patent Register has not been uploaded yet.</p>
      ) : !reg.data.patents.length ? (
        <p className="text-[14px] text-mute">No patent listed for a product with exactly these ingredients.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[14px]">
            <thead>
              <tr>
                <th className={th}>Patent</th>
                <th className={th}>Category</th>
                <th className={th}>Products</th>
                <th className={th}>Expires</th>
              </tr>
            </thead>
            <tbody>
              {reg.data.patents.map((p) => (
                <tr key={p.patent} className="border-t border-line align-top transition-colors hover:bg-sand/40">
                  <td className={td}>
                    <span className="flex items-center gap-2">
                      <a href={CIPO_PATENT_URL(p.patent)} {...newTab} className="font-medium underline decoration-black/20 underline-offset-4 hover:decoration-orange">
                        CA {p.patent}
                      </a>
                      <SearchLink number={`CA${p.patent}`} />
                    </span>
                  </td>
                  <td className={`${td} text-[13.5px]`}>{p.category ?? "—"}</td>
                  <td className={`${td} text-[13.5px]`}>{p.brands.join(", ") || "—"}</td>
                  <td className={td}>
                    <D iso={p.expires} today={today} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/** EU regulatory data protection from the EMA list of centrally authorised medicines. */
function EuRegulatory({
  record,
  ema,
  today,
  designations,
}: {
  record: LibraryRecord;
  ema: { data: EmaData | null; error: string | null };
  today: string;
  designations: { data: OrphanDesignation[] | null; error: string | null; loaded: boolean };
}) {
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
          <dt className="text-mute">Orphan medicine</dt>
          <dd>
            {p.orphan.length ? (
              <span className="font-medium text-orange-text">Yes · 10 years of market exclusivity</span>
            ) : (
              <span>No · 8 years of data protection</span>
            )}
          </dd>
          <dt className="text-mute">Data exclusivity (8 y)</dt>
          <dd>
            <D iso={p.dataExclusivityEnd} today={today} />
            {lib.kind === "date" && lib.date && !p.orphan.length && (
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
                {lib.kind === "date" && lib.date && (
                  <span className={`ml-2 text-[12.5px] ${lib.date === o.end ? "text-[#256B42]" : "text-orange-text"}`}>
                    {lib.date === o.end ? "✓ library" : `library: ${formatDate(lib.date)}`}
                  </span>
                )}
              </dd>
            </Fragment>
          ))}
          <dt className="text-mute">Generics</dt>
          <dd>{p.generics ? `${p.generics} authorised` : "None authorised centrally"}</dd>
        </dl>
      )}
      {designations.loaded && (designations.data?.length ?? 0) > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <p className="text-[12px] font-semibold tracking-[0.1em] text-mute uppercase">Orphan designations · EMA register</p>
          <ul className="mt-2 space-y-1.5 text-[13.5px]">
            {designations.data!.map((d) => (
              <li key={d.number} className="flex flex-wrap items-baseline gap-x-3">
                {d.url ? (
                  <a href={d.url} {...newTab} className="font-medium tabular underline decoration-black/15 underline-offset-4 hover:decoration-orange">
                    {d.number}
                  </a>
                ) : (
                  <span className="font-medium tabular">{d.number}</span>
                )}
                <span className={d.status === "Positive" ? "text-[#256B42]" : "text-mute"}>{d.status === "Positive" ? "Designated" : d.status}</span>
                <span className="text-mute">
                  {d.date ? formatDate(d.date) : ""} · {d.intendedUse}
                  {d.medicine ? ` · ${d.medicine}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {p && p.medicines.length > 0 && (
        <ul className="mt-4 divide-y divide-line border-t border-line text-[14px]">
          {[...p.medicines]
            .sort((a, b) => (a.authorised ?? "9").localeCompare(b.authorised ?? "9"))
            .map((m) => (
              <li key={m.name + (m.authorised ?? "")} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2">
                <span>
                  {m.url ? (
                    <a href={m.url} {...newTab} className="font-medium underline decoration-black/15 underline-offset-4 hover:decoration-orange">
                      {m.name}
                    </a>
                  ) : (
                    <span className="font-medium">{m.name}</span>
                  )}
                  {m === p.reference && <span className="ml-2 text-[12px] text-orange-text">reference</span>}
                  {(m.generic || m.biosimilar || m.orphan) && (
                    <span className="ml-2 text-[12px] text-mute">{m.generic ? "generic" : m.biosimilar ? "biosimilar" : "orphan"}</span>
                  )}
                </span>
                <span className="text-[13px] text-mute tabular">
                  {m.authorised ? formatDate(m.authorised) : "—"}
                  {m.status && !/^authori[sz]ed$/i.test(m.status) && <span className="ml-2">· {m.status.toLowerCase()}</span>}
                </span>
              </li>
            ))}
        </ul>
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
                  <th className={th}>Data protection ends (8 y)</th>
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
                      <D iso={addMonths(row.noc, 96)} today={today} />
                      {row.pediatric && <span className="block text-[12.5px] text-mute">Paediatric extension in the register, not counted</span>}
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

function FamilyPatents({
  areas,
  family,
  hasEps,
  today,
}: {
  areas: ("US" | "CA" | "LA")[];
  family: { data: DrugRegionPatents[] | null; error: string | null };
  hasEps: boolean;
  today: string;
}) {
  const rows: { app: LatinApplication; ep: string }[] = [];
  const seen = new Set<string>();
  for (const f of family.data ?? [])
    for (const app of [...(areas.includes("US") ? f.us : []), ...(areas.includes("CA") ? f.canada : []), ...(areas.includes("LA") ? f.latin : [])]) {
      const key = `${app.country}${app.applicationNumber}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ app, ep: f.ep });
    }
  const order = (c: string) => (c === "US" ? 0 : c === "CA" ? 1 : 2);
  rows.sort((a, b) => order(a.app.country) - order(b.app.country) || a.app.country.localeCompare(b.app.country) || Number(b.app.relation === "direct") - Number(a.app.relation === "direct"));
  const failed = family.data?.filter((f) => f.error) ?? [];

  return (
    <>
      <SourceNote>EPO INPADOC family and legal events of the library&apos;s EP patents · status derived by PIT · term = filing date + 20 years</SourceNote>
      {!hasEps ? (
        <p className="text-[14px] text-mute">No EP patent in the library to follow.</p>
      ) : family.error ? (
        <p className="text-[14px] text-[#A12F2F]">{family.error}</p>
      ) : !family.data ? (
        <p className="animate-pulse text-[14px] text-mute">Loading the patent families from the EPO…</p>
      ) : rows.length === 0 ? (
        <p className="text-[14px] text-mute">No family member in the selected regions.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[14px]">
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
                const pub = app.publications.at(-1)?.number;
                const link =
                  app.country === "CA" ? CIPO_PATENT_URL(digits) : app.country === "US" && pub ? `https://patents.google.com/patent/${pub}` : (app.office?.url ?? app.espacenetUrl);
                return (
                  <tr key={app.country + app.applicationNumber} className="border-t border-line align-top transition-colors hover:bg-sand/40">
                    <td className={td}>
                      <span className="flex items-center gap-2">
                        <Flag code={app.country} title={app.countryName} />
                        <a href={link} {...newTab} className="font-medium underline decoration-black/20 underline-offset-4 hover:decoration-orange">
                          {app.applicationNumber}
                        </a>
                        {pub && <SearchLink number={pub} />}
                      </span>
                      {pub && <span className="ml-[26px] block text-[12px] text-mute">{pub}</span>}
                      {app.relation === "related" && <span className="ml-[26px] block text-[12px] text-mute">Related family member</span>}
                    </td>
                    <td className={td} style={{ color: TONE[app.status.tone] }}>
                      {app.status.label}
                      {app.flags.map((f) => (
                        <span key={f.kind} className="block text-[12px] text-[#A12F2F]">
                          {f.label}
                        </span>
                      ))}
                    </td>
                    <td className={td} title={app.termBasis ?? undefined}>
                      <D iso={app.termEnd} today={today} />
                      {app.country === "US" && app.termEnd && <span className="block text-[11.5px] text-mute">estimate · see Orange Book</span>}
                    </td>
                    <td className={td}>
                      <EpLink ep={ep} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {failed.length > 0 && <p className="mt-2 text-[12.5px] text-mute">Not retrieved: {failed.map((f) => f.ep).join(", ")}</p>}
    </>
  );
}

/* ---------------- United States ---------------- */

function UsRegulatory({ us, today }: { us: { data: UsResult | null; error: string | null }; today: string }) {
  if (us.error) return <p className="text-[14px] text-[#A12F2F]">{us.error}</p>;
  if (!us.data) return <p className="animate-pulse text-[14px] text-mute">Loading the FDA Orange Book…</p>;
  const d = us.data;
  if (!d.products.length) return <p className="text-[14px] text-mute">No FDA-approved product with exactly these active ingredients in the Orange Book.</p>;
  return (
    <div className="space-y-8">
      <Block title="Products" aside={d.updated ? `Orange Book updated ${formatDate(d.updated)}` : null}>
        <ul className="divide-y divide-line text-[14px]">
          {d.products.map((p) => (
            <li key={p.brand + p.application} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 py-2.5">
              <span>
                <span className="font-medium">{p.brand}</span>
                <span className="ml-2 text-[12.5px] text-mute">{p.application}</span>
                {p.forms.length > 0 && <span className="block text-[12.5px] text-mute">{p.forms.join(", ")}</span>}
              </span>
              <span className="text-[13px] text-mute tabular">
                {p.approval === "pre-1982" ? "Approved before 1982" : p.approval ? `Approved ${formatDate(p.approval)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </Block>
      {d.exclusivities.length > 0 && (
        <Block title="Exclusivities">
          <ul className="divide-y divide-line text-[14px]">
            {d.exclusivities
              .filter((x) => x.code.split("-")[0] !== "PED")
              .map((x) => (
                <li key={x.code} className="flex flex-wrap items-baseline justify-between gap-x-6 py-2">
                  <span>
                    {exclusivityLabel(x.code)} <span className="ml-1 text-[12.5px] text-mute">{x.code}</span>
                  </span>
                  <D iso={x.expires} today={today} />
                </li>
              ))}
          </ul>
        </Block>
      )}
    </div>
  );
}

/* ---------------- Europe: decentralised / mutual recognition (uploaded MRI exports) ---------------- */

const MRI_SEARCH = "https://mri-production.cts-mrp.eu/product-search";

/** The substance to type into the MRI search: a combination's products also come up under its first substance. */
const mriTerm = (r: LibraryRecord) => (r.ingredients.length > 1 ? [...r.ingredients].sort((a, b) => a.localeCompare(b))[0] : r.ingredients[0]) ?? r.title;

/**
 * Search in MRI: copies the substance and opens the MRI product index (it exports only the rows on
 * screen and takes no search from the address). The export is uploaded right here and added to
 * PIT's MRI data, for every medicine.
 */
function MriSearch({ record, onUploaded }: { record: LibraryRecord; onUploaded: (data: MriData) => void }) {
  const term = mriTerm(record);
  const [state, setState] = useState<{ s: "idle" | "busy" | "done" | "error"; text?: string }>({ s: "idle" });
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const copy = () => {
    void navigator.clipboard
      ?.writeText(term)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => undefined);
  };
  const upload = async (files: File[]) => {
    setState({ s: "busy", text: files.length > 1 ? `Adding ${files.length} files…` : "Adding the export…" });
    let read = 0;
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch("/api/mri/upload?mode=publish", { method: "POST", body: fd, credentials: "same-origin" });
        const b = (await res.json().catch(() => ({}))) as { ok?: boolean; data?: { rows: number }; error?: { message: string } };
        if (!res.ok || !b.ok) throw new Error(`${files.length > 1 ? `${file.name}: ` : ""}${b.error?.message ?? `HTTP ${res.status}`}`);
        read += b.data?.rows ?? 0;
      }
      const fresh = (await fetch(`/api/mri?ingredients=${encodeURIComponent(record.ingredients.join(","))}`, { cache: "no-store" }).then((r) => r.json())) as {
        ok: boolean;
        data?: MriData | null;
      };
      if (fresh.ok && fresh.data) onUploaded(fresh.data);
      const mine = fresh.data ? mriProductsFor(record.ingredients, fresh.data).length : 0;
      setState({ s: "done", text: `${read} products added to PIT · ${mine} with exactly these active substances.` });
    } catch (e) {
      setState({ s: "error", text: (e as Error).message });
    } finally {
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="mb-4 rounded-[10px] border border-line bg-sand/50 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={MRI_SEARCH}
          target="_blank"
          rel="noopener noreferrer"
          onClick={copy}
          className="inline-flex h-9 items-center rounded-[8px] bg-ink px-3.5 text-[13.5px] font-medium text-white hover:bg-black"
        >
          1 · Search “{term}” in MRI ↗
        </a>
        <label
          className={`inline-flex h-9 cursor-pointer items-center rounded-[8px] border border-line bg-white px-3.5 text-[13.5px] font-medium text-ink hover:border-ink/40 ${
            state.s === "busy" ? "pointer-events-none opacity-50" : ""
          }`}
        >
          {state.s === "busy" ? state.text : "2 · Upload the MRI export"}
          <input
            ref={input}
            type="file"
            multiple
            accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              if (files.length) void upload(files);
            }}
          />
        </label>
        {copied && <span className="text-[12.5px] text-mute">“{term}” copied: paste it into the MRI search.</span>}
      </div>
      <p className="mt-2 text-[12.5px] text-mute">
        In MRI: paste the name, search, show the most rows per page, then export to Excel. PIT adds the export to its MRI data.
      </p>
      {state.s === "done" && <p className="mt-1.5 text-[13px] font-medium text-[#256B42]">{state.text}</p>}
      {state.s === "error" && <p className="mt-1.5 text-[13px] text-[#A12F2F]">{state.text}</p>}
    </div>
  );
}

function MriBlock({
  products,
  first,
  uploaded,
  today,
  record,
  onUploaded,
}: {
  products: MriProduct[];
  first: MriProduct | null;
  uploaded: boolean;
  today: string;
  record: LibraryRecord;
  onUploaded: (data: MriData) => void;
}) {
  return (
    <Block
      title="Decentralised / mutual recognition · MRI"
      aside={
        <a href="/uploads" className="underline-offset-4 hover:text-ink hover:underline">
          Uploads
        </a>
      }
    >
      <MriSearch record={record} onUploaded={onUploaded} />
      {!uploaded ? (
        <p className="text-[14px] text-mute">No MRI export uploaded yet.</p>
      ) : !products.length ? (
        <p className="text-[14px] text-mute">No product with exactly these active substances in the uploaded MRI data.</p>
      ) : (
        <>
          {first?.date && (
            <p className="mb-3 text-[14px]">
              <span className="text-mute">First non-generic DCP / MRP authorisation: </span>
              {first.name} · {formatDate(first.date)}
              <span className="text-mute"> → data protection (8 y) </span>
              <D iso={addMonths(first.date, 96)} today={today} />
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[13.5px]">
              <thead>
                <tr>
                  <th className={th}>Product</th>
                  <th className={th}>Procedure</th>
                  <th className={th}>RMS</th>
                  <th className={th}>Date</th>
                  <th className={th}>Legal basis</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p, i) => (
                  <tr key={i} className={`border-t border-line align-top ${p === first ? "bg-[#FFF6EE]" : ""}`}>
                    <td className={td}>
                      {p.name}
                      {p.holder && <span className="block text-[12px] text-mute">{p.holder}</span>}
                    </td>
                    <td className={td}>{[p.procedure, p.type].filter(Boolean).join(" · ") || "—"}</td>
                    <td className={td}>{p.rms ?? "—"}</td>
                    <td className={`${td} tabular`}>{p.date ? formatDate(p.date) : "—"}</td>
                    <td className={td}>
                      {p.legalBasis ?? "—"}
                      {isGenericProduct(p) && <span className="block text-[12px] text-mute">generic: does not start data protection</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Block>
  );
}

/** What PIT found for a molecule patent the library names only by date. */
const VERIFICATION_LABEL: Record<string, string> = {
  VERIFIED: "Verified: claims the compound, dates confirm it",
  SUPPORTED_CANDIDATE: "Candidate: claims the compound, the library's dates do not confirm it",
  MANUAL_REVIEW_REQUIRED: "Review required",
  UNVERIFIED: "Unverified",
  CONFLICTING: "Conflicting sources",
};

function MoleculeFound({ find, inList }: { find: MoleculeFind | null; inList: boolean }) {
  if (!find) return null;
  const incomplete = find.incomplete?.length ? (
    <span className="block text-[12.5px] text-[#8a5a00]">Search incomplete: {find.incomplete.join(" · ")}</span>
  ) : null;
  const read = (find.candidates ?? []).filter((c) => c.type && c.type !== "compound");
  if (!find.ep || find.confidence === "none" || find.confidence === "low")
    return (
      <div className="mb-3 text-[13px] text-mute">
        Molecule patent not identified: {find.check.toLowerCase()}.
        {read.length > 0 && (
          <span className="block text-[12.5px]">
            Set aside (claims are not the compound): {read.slice(0, 6).map((c) => `${c.ep} (${c.type})`).join(", ")}
          </span>
        )}
        {incomplete}
      </div>
    );
  const tone = find.verification === "VERIFIED" || find.confidence === "high" ? "border-[#2E7D4F]/30 bg-[#F3FAF5]" : "border-[#B7791F]/35 bg-[#FFF8E8]";
  return (
    <div className={`mb-4 rounded-[10px] border px-4 py-3 text-[13.5px] ${tone}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-medium text-ink">
          Molecule patent identified by PIT:{" "}
          <a href={pageUrl.europe(find.ep)} {...newTab} className="underline decoration-black/20 underline-offset-4 hover:decoration-orange">
            {find.ep}
          </a>
        </span>
        <SearchLink number={find.ep} />
        <span className="text-mute">
          {VERIFICATION_LABEL[find.verification ?? ""] ?? find.check} · {find.check}
          {find.termEnd ? ` · term ${formatDate(find.termEnd)}` : ""} · via {find.via}
          {!inList ? " · not in the library's patent list" : ""}
        </span>
      </div>
      {incomplete}
    </div>
  );
}

/** The library's values that the official data contradicts, above the PIT estimate. */
function LibraryCheckNotice({ issues }: { issues: LibraryIssue[] }) {
  const [open, setOpen] = useState(false);
  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.length - errors;
  const tone = errors ? "border-[#A12F2F]/25 bg-[#FDF4F4]" : "border-[#B7791F]/35 bg-[#FFF8E8]";
  return (
    <section aria-label="Library check" className={`overflow-hidden rounded-[10px] border ${tone}`}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full flex-wrap items-baseline justify-between gap-x-3 px-4 py-3 text-left">
        <span className={`text-[14.5px] font-medium ${errors ? "text-[#A12F2F]" : "text-[#8a5a00]"}`}>
          Library check: {[errors ? `${errors} ${errors === 1 ? "error" : "errors"}` : "", warnings ? `${warnings} to check` : ""].filter(Boolean).join(" · ")}
        </span>
        <span className="text-[13px] text-mute">The library may be wrong here: official data differs · {open ? "Hide" : "Show"}</span>
      </button>
      {open && (
        <ul className="divide-y divide-line border-t border-line bg-white">
          {issues.map((i, n) => (
            <IssueRow key={n} issue={i} />
          ))}
        </ul>
      )}
    </section>
  );
}
