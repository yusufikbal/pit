"use client";

import { Pill } from "lucide-react";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { addMonths, formatDate, todayIso } from "@/lib/dates";
import type { LibraryRecord, ProtectionValue } from "@/lib/library/model";
import { searchLibrary, type MatchKind, type SearchHit } from "@/lib/library/search";
import { protectionState, regionSummary } from "@/lib/library/status";
import type { DrugRegionPatents } from "@/lib/library/regions";
import { euProtection, type EmaData, type EparTypes } from "@/lib/ema/medicines";
import { canadaRegulatory, CIPO_PATENT_URL, type CanadaRegulatory, type HcRegisters } from "@/lib/canada/register";
import type { HcPatentRegister, ListedPatent } from "@/lib/canada/patentRegister";
import { isCombination, moleculeInfo, patentTypeMap } from "@/lib/library/entry";
import { type PatentTypeInfo } from "@/lib/library/patentType";
import { forRouteGroup, recordRouteGroup, type RouteGroup } from "@/lib/library/productForm";
import { trBrand, type TrProduct } from "@/lib/turkey/titck";
import type { CaProduct } from "@/lib/canada/dpd";
import type { CoProduct } from "@/lib/colombia/invima";
import type { UsApplication } from "@/lib/us/drugsFda";
import type { BrData } from "@/lib/library/focus";
import { earliestFound, type MatchResult } from "@/lib/official/match";
import { EU_EAST } from "@/lib/epo/familyParser";
import { referenceProduct, type PurpleProduct } from "@/lib/us/purpleBook";
import type { UsStatus } from "@/lib/us/uspto";
import type { SaProduct } from "@/lib/saudi/sfda";
import { extensionCell, productCell, type FocusCell, type FocusInput } from "@/lib/library/focus";
import { CHOICE_LABEL, CountryChooser, type CountryChoice } from "./v3/CountryChooser";
import { type Coverage } from "./v2/CountryOverview";
import { CountryPages } from "./v3/CountryPages";
import { sameIngredient } from "@/lib/library/search";
import type { MoleculeFind } from "@/lib/library/moleculeFinder";
import { genericEntry } from "@/lib/library/entry";
import { exclusivityLabel, type UsResult } from "@/lib/us/orangeBook";
import type { OrphanDesignation } from "@/lib/ema/orphan";
import { mriFirstAuthorisation, mriProductsFor, type MriData } from "@/lib/mri/model";
import { LibraryPanel } from "./LibraryPanel";
import { OPS_ACTIVITY_EVENT } from "./UsageMeter";
import { useEma } from "./useEma";
import { useShared } from "./useShared";
import { inPage, newTab, pageUrl } from "./links";
import { useLibrary } from "./useLibrary";

export type DrugRegion = "ALL" | "TR" | "EU" | "US" | "CA" | "LA" | "SA" | "AE" | "CAM" | "EEU";
export const DRUG_REGIONS: DrugRegion[] = ["ALL", "TR", "EU", "US", "CA", "LA"];
type Area = Exclude<DrugRegion, "ALL">;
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
  onOpenRecord,
  openLibrary = false,
  targets,
}: {
  query: string;
  /** Title of the medicine whose page is open (several results: chosen from the list). */
  record: string | null;
  /** Kept for callers; the country is chosen on the page. */
  region?: DrugRegion;
  onOpenRecord: (title: string) => void;
  openLibrary?: boolean;
  /** Countries chosen in the search shell (then the page has no picker of its own). */
  targets?: Area[];
}) {
  const lib = useLibrary();
  const [showPanel, setShowPanel] = useState(openLibrary || !query);
  const hits = useMemo(() => (lib.library && query ? searchLibrary(lib.library.records, query) : []), [lib.library, query]);
  const record = useMemo(() => {
    if (!lib.library) return null;
    if (recordTitle) return hits.find((h) => h.record.title === recordTitle)?.record ?? lib.library.records.find((r) => r.title === recordTitle) ?? null;
    return hits.length === 1 ? hits[0].record : null;
  }, [lib.library, hits, recordTitle]);
  const noLibrary = !lib.loading && !lib.library;
  // The country is always asked first (map), unless the address or the question names one.
  const [country, setCountry] = useState<CountryChoice | null>(() => {
    if (typeof window === "undefined") return null;
    const c = new URL(window.location.href).searchParams.get("c");
    if (c && CHOICE_LABEL[c]) return c;
    if (targets && targets.length === 1) return targets[0];
    return null;
  });
  const pickCountry = (c: CountryChoice | null) => {
    setCountry(c);
    try {
      const url = new URL(window.location.href);
      if (c) url.searchParams.set("c", c);
      else url.searchParams.delete("c");
      url.searchParams.delete("cc");
      url.searchParams.delete("tab");
      window.history.pushState(null, "", url);
      window.scrollTo({ top: 0 });
    } catch {
      /* ignore */
    }
  };
  useEffect(() => {
    const onPop = () => {
      const c = new URL(window.location.href).searchParams.get("c");
      setCountry(c && CHOICE_LABEL[c] ? c : null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  // A group (LA, CAM, EEU) or one of its countries ("LA-BR", "CAM-GT", "EEU-PL") reads the group's data.
  const areas: Area[] = !country ? [] : [(country.split("-")[0] as Area)];

  return (
    <div>
      <section className="border-b border-line bg-white">
        <div className="mx-auto max-w-6xl px-5 pt-5 pb-4 sm:px-8">
          <p className="flex items-center gap-1.5 text-[11.5px] font-semibold tracking-[0.08em] text-mute uppercase">
            <Pill className="size-3.5" aria-hidden />
            PIT Drug Search
          </p>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-[24px] leading-tight font-semibold tracking-[-0.01em] text-ink">{record ? record.title : query || "Drug patent library"}</h1>
            {record && (
              <span className="text-[13.5px] text-mute">
                {record.ingredients.join(" + ")}
                {recordRouteGroup(record) ? ` · ${ROUTE_LABEL[recordRouteGroup(record)!]}` : ""}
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
          {record && country && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <span className="rounded-[8px] bg-orange px-3 py-1.5 text-[14px] font-semibold text-white">{CHOICE_LABEL[country]}</span>
              <button type="button" onClick={() => pickCountry(null)} className="text-[13.5px] font-medium text-orange-text hover:underline">
                Choose another country
              </button>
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

        {record && !country ? (
          <CountryChooser onPick={pickCountry} />
        ) : record && country ? (
          <RecordPage
            key={`${record.id}-${country}`}
            record={record}
            areas={areas}
            country={country}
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


function RecordPage({
  record: r,
  areas,
  country,
  components,
}: {
  record: LibraryRecord;
  areas: Area[];
  /** The country being assessed: TR, EU, US, CA, LA (all) or LA-<country>. */
  country: CountryChoice;
  components: LibraryRecord[];
}) {
  const today = todayIso();
  const [showText, setShowText] = useState(false);
  const has = (a: Area) => areas.includes(a);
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
  // EMA serves Europe and Türkiye (data exclusivity counts from the first Customs Union authorisation).
  const ema = useEma(has("EU") || has("TR") || has("EEU"));
  const trProducts = useShared<{ asOf: string | null; source: "live" | "copy"; products: TrProduct[] }>(
    has("TR") ? `/api/tr-products?ingredients=${encodeURIComponent(r.ingredients.join(","))}${recordRouteGroup(r) ? `&form=${recordRouteGroup(r)}` : ""}` : null,
  );
  const usBla = useShared<UsApplication[]>(
    has("US") ? `/api/us-bla?ingredients=${encodeURIComponent(r.ingredients.join(","))}${recordRouteGroup(r) ? `&form=${recordRouteGroup(r)}` : ""}` : null,
  );
  // USPTO status of the US applications in the patent families (only when the server has a USPTO key).
  const usApps = useMemo(
    () => [...new Set((family.data ?? []).flatMap((f) => f.us.map((a) => a.applicationNumber)))].slice(0, 40),
    [family.data],
  );
  const usStatus = useShared<Record<string, UsStatus> | null>(has("US") && usApps.length ? `/api/us-status?apps=${encodeURIComponent(usApps.join(","))}` : null);
  // Purple Book (FDA monthly file): licence types and the exclusivity dates FDA has published.
  const usPurple = useShared<{ edition: string | null; file: string | null; source: "live" | "copy"; products: PurpleProduct[] }>(
    has("US") ? `/api/us-purple?ingredients=${encodeURIComponent(r.ingredients.join(","))}` : null,
  );
  const usBlaFirst = useMemo(() => {
    const pref = referenceProduct(usPurple.data?.products ?? []);
    if (pref && (pref.firstLicensure || pref.approved))
      return {
        date: (pref.firstLicensure ?? pref.approved)!,
        name: `${pref.brands[0] ?? pref.bla} (${pref.bla})`,
        exclusivity: pref.refExclusivity,
        firstLicensure: !!pref.firstLicensure,
      };
    const list = [...(usBla.data ?? [])].filter((a) => a.approved).sort((a, b) => a.approved!.localeCompare(b.approved!));
    const ref = list.find((a) => a.reference) ?? list[0];
    return ref ? { date: ref.approved!, name: `${ref.brands[0] ?? ref.application} (${ref.application})` } : null;
  }, [usBla.data, usPurple.data]);
  // Earliest known approval of a single substance: FDA (Drugs@FDA), EMA, MRI, TİTCK — the earliest
  // of them bounds any compound patent (filed before the first approval).
  const fdaFirst = useShared<{ date: string; application: string; brand: string | null } | null>(
    r.ingredients.length === 1 ? `/api/first-approval?ingredient=${encodeURIComponent(r.ingredients[0])}` : null,
  );
  // UAE: PIT's copy of the EDE directory (imported official export), matched to the record.
  const aeEde = useShared<{ meta: { updatedAt: string | null; file: string | null; records: number } | null; result: MatchResult | null }>(
    has("AE") ? `/api/official/products?country=AE&source=ede&ingredients=${ingredientsParam}${recordRouteGroup(r) ? `&form=${recordRouteGroup(r)}` : ""}` : null,
  );
  const aeProducts = useMemo(() => {
    if (!aeEde.data) return undefined;
    if (!aeEde.data.meta) return null;
    const list = aeEde.data.result?.products ?? [];
    const e = earliestFound(list);
    return { count: list.length, earliest: e ? { name: e.product_name, date: e.registration_date! } : null, datasetDate: aeEde.data.meta.updatedAt };
  }, [aeEde.data]);
  const saProducts = useShared<{ edition: string | null; files: string[]; source: "live" | "copy"; products: SaProduct[] }>(
    has("SA") ? `/api/sa-products?ingredients=${encodeURIComponent(r.ingredients.join(","))}${recordRouteGroup(r) ? `&form=${recordRouteGroup(r)}` : ""}` : null,
  );
  const caProducts = useShared<{ products: CaProduct[]; notRead: number }>(
    has("CA") ? `/api/ca-products?ingredients=${encodeURIComponent(r.ingredients.join(","))}${recordRouteGroup(r) ? `&form=${recordRouteGroup(r)}` : ""}` : null,
  );
  const coProducts = useShared<{ products: CoProduct[] }>(
    has("LA") ? `/api/co-products?ingredients=${encodeURIComponent(r.ingredients.join(","))}${recordRouteGroup(r) ? `&form=${recordRouteGroup(r)}` : ""}` : null,
  );
  const brProducts = useShared<BrData>(
    has("LA") ? `/api/br-products?ingredients=${encodeURIComponent(r.ingredients.join(","))}${recordRouteGroup(r) ? `&form=${recordRouteGroup(r)}` : ""}` : null,
  );
  const trFirst = useMemo(() => {
    const p = [...(trProducts.data?.products ?? [])].filter((x) => x.licensed).sort((a, b) => a.licensed!.localeCompare(b.licensed!))[0];
    return p ? { date: p.licensed!, name: trBrand(p.name) } : null;
  }, [trProducts.data]);
  // National EU authorisations (uploaded exports) still count for the first EU authorisation.
  const mri = useShared<MriData | null>(has("EU") || has("TR") || has("EEU") ? `/api/mri?ingredients=${encodeURIComponent(r.ingredients.join(","))}` : null);
  const orphanDesignations = useShared<OrphanDesignation[]>(has("EU") || has("EEU") ? `/api/ema-orphan?ingredients=${encodeURIComponent(r.ingredients.join(","))}` : null);
  const hc = useShared<HcRegisters>(has("CA") ? "/api/canada-register" : null);
  const hcReg = useShared<{ meta: HcPatentRegister["meta"]; patents: ListedPatent[] } | null>(has("CA") ? `/api/hc-patents?ingredients=${ingredientsParam}` : null);
  const us = useShared<UsResult>(has("US") ? `/api/us?ingredients=${ingredientsParam}` : null);
  const canada = useMemo(() => (hc.data ? canadaRegulatory(r.ingredients, hc.data) : null), [hc.data, r.ingredients]);
  // EPAR legal type of the reference candidates: a hybrid / generic application is never the reference.
  const epar = useShared<EparTypes>(has("EU") || has("TR") || has("EEU") ? `/api/ema-legal?ingredients=${ingredientsParam}` : null);
  const eu = useMemo(() => (ema.data ? euProtection(r.ingredients, ema.data, epar.data) : null), [ema.data, r.ingredients, epar.data]);
  const mriProducts = useMemo(() => mriProductsFor(r.ingredients, mri.data ?? null), [mri.data, r.ingredients]);
  const mriFirst = useMemo(() => mriFirstAuthorisation(mriProducts), [mriProducts]);
  const firstApproval = useMemo(() => {
    if (r.ingredients.length !== 1) return null;
    const list = [
      fdaFirst.data ? { date: fdaFirst.data.date, name: `FDA ${fdaFirst.data.application.replace(/^(NDA|ANDA|BLA)/, "$1 ")}${fdaFirst.data.brand ? ` ${fdaFirst.data.brand}` : ""}` } : null,
      eu?.reference?.authorised ? { date: eu.reference.authorised, name: `EMA ${eu.reference.name}` } : null,
      ...(eu?.relying ?? []).map((x) => (x.medicine.authorised ? { date: x.medicine.authorised, name: `EMA ${x.medicine.name}` } : null)),
      mriFirst ? { date: mriFirst.date, name: `MRI ${mriFirst.product.name ?? ""}`.trim() } : null,
      trFirst ? { date: trFirst.date, name: `TİTCK ${trFirst.name}` } : null,
    ].filter((x): x is { date: string; name: string } => !!x);
    return list.sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
  }, [r.ingredients, fdaFirst.data, eu, mriFirst, trFirst]);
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
        trFirst,
        usBlaFirst,
        firstApproval,
        aeProducts,
        usStatus: usStatus.data,
      }),
    [r, today, areas, eu, mriFirst, family.data, canada, hc.data, hcReg.data, us.data, foundEp, found.data, components, types, trFirst, usBlaFirst, usStatus.data, firstApproval, aeProducts],
  );
  const spcByEp = useMemo(() => new Map((family.data ?? []).map((f) => [f.ep, f.spc])), [family.data]);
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
        if (fam) checked.push(fam, "Turkish annual fees and lapses reported to the EPO");
        if (trProducts.data) checked.push("TİTCK licensed products list");
        if (eu) checked.push("EMA medicines data");
        missing.push("TÜRKPATENT register (no automated access)");
        label = fam ? "Partial coverage" : "Limited coverage";
      } else if (row.key === "EU") {
        checked.push("Patent library");
        if (fam) checked.push(fam, "SPC grants (INPADOC events)");
        if (eu) checked.push("EMA medicines data");
        missing.push("National SPC registers");
        label = fam && eu ? "Multiple sources checked" : "Partial coverage";
      } else if (row.key === "US") {
        if (us.data) checked.push("FDA Orange Book");
        if (usBla.data?.length) checked.push("Drugs@FDA (biologics)");
        if (usPurple.data?.products.length) checked.push(`FDA Purple Book${usPurple.data.edition ? ` (${usPurple.data.edition})` : ""}`);
        if (fam) checked.push(fam);
        missing.push("USPTO PTA / PTE", "Patents not listed in the Orange Book");
        label = us.error ? "Source unavailable" : us.data && fam ? "Partial coverage" : "Limited coverage";
      } else if (row.key === "CA") {
        if (hc.data) checked.push(hc.data.source === "live" ? "Health Canada registers (live)" : "Health Canada registers (PIT copy)");
        if (hcReg.data) checked.push("Health Canada Patent Register");
        if (caProducts.data) checked.push("Health Canada Drug Product Database");
        if (fam) checked.push(fam);
        missing.push("CIPO register");
        label = hc.data && hcReg.data && fam ? (hc.data.source === "live" ? "Multiple sources checked" : "Partial coverage") : "Limited coverage";
      } else if (row.key.startsWith("EEU-")) {
        const cc = row.key.slice(4);
        checked.push("Patent library");
        if (fam) checked.push(fam, EU_EAST.includes(cc) ? "Validation, annual fees, lapses and SPCs reported to the EPO for this country" : "National and Eurasian (EA) members of the families");
        if (EU_EAST.includes(cc) && eu) checked.push("EMA medicines data (central authorisations valid in all EU states)");
        missing.push("National patent register", ...(EU_EAST.includes(cc) ? ["National SPC register", "National-only marketing authorisations"] : ["National medicines register"]));
        label = fam ? "Partial coverage" : "Limited coverage";
      } else if (row.key.startsWith("CAM-")) {
        if (fam) checked.push(fam);
        if (row.key === "CAM-SV") checked.push("SRS El Salvador data-protection list");
        missing.push("National patent register", "National medicines register");
        label = "Limited coverage";
      } else if (row.key === "SA" || row.key === "AE") {
        if (fam) checked.push(fam);
        if (row.key === "SA" && saProducts.data) checked.push("SFDA open data (registered human medicines)");
        missing.push(...(row.key === "SA" ? ["SAIP patent register"] : ["GCC Patent Office register", "EDE / MOHAP registered medicines list (paid request only)"]));
        label = fam ? "Partial coverage" : "Limited coverage";
      } else {
        if (fam) checked.push(fam);
        if (row.key === "LA-BR" && brProducts.data) checked.push("ANVISA registered medicines");
        if (row.key === "LA-CO" && coProducts.data) checked.push("INVIMA registered medicines");
        const inpi = row.key === "LA-BR" ? family.data?.find((f) => f.inpi)?.inpi : null;
        if (inpi) checked.push(`INPI patent gazette since 2007, up to issue ${inpi.issue} (${formatDate(inpi.asOf)})`);
        else missing.push("National patent register");
        if (row.key !== "LA-BR" && row.key !== "LA-CO") missing.push("National medicines register");
        label = "Limited coverage";
      }
      if (famFailed) label = "Source unavailable";
      else if (row.molecule.state === "unknown" && row.molecule.source.startsWith("Review")) label = "Review required";
      out[row.key] = { label, checked, missing };
    }
    return out;
  }, [entry, family.data, family.error, eu, us.data, us.error, hc.data, hcReg.data, trProducts.data, brProducts.data, caProducts.data, coProducts.data, usBla.data, usPurple.data, saProducts.data]);
  // Canadian patents the EPO data shows as lapsed (number → effective date).
  const caLapsed = useMemo(() => {
    const m = new Map<string, string | null>();
    for (const f of family.data ?? [])
      for (const a of f.canada)
        if (/lapsed|expired/i.test(a.status.code + a.status.label) && a.status.code !== "granted") {
          const eff = /Effective DATE\s+(\d{4})(\d{2})(\d{2})/.exec(a.lastEvent?.text.join(" ") ?? "");
          m.set(a.applicationNumber.replace(/\D/g, ""), eff ? `${eff[1]}-${eff[2]}-${eff[3]}` : a.status.date);
        }
    return m;
  }, [family.data]);
  // The rows of the country being assessed (Latin America as a whole: each of its countries).
  const shown = useMemo(
    () => entry.filter((e) => (country === "LA" || country === "CAM" || country === "EEU" ? e.key.startsWith(`${country}-`) : e.key === country)),
    [entry, country],
  );
  // SPC / extension and product on the market, per country row.
  const focus = useMemo(() => {
    const usForm = us.data ? forRouteGroup(us.data, recordRouteGroup(r)) : null;
    const out: Record<string, { extension: FocusCell; product: FocusCell }> = {};
    for (const row of entry) {
      const x: FocusInput = {
        key: row.key,
        today,
        moleculeEp: info.patent?.ep ?? foundEp,
        firstApproval,
        ae: { data: aeEde.data ?? null, failed: !!aeEde.error },
        spcByEp: family.data ? spcByEp : null,
        familyFailed: !!family.error,
        ema: { data: eu, loaded: !!ema.data || !!ema.error, failed: !!ema.error },
        mri: mriProducts,
        mriFirst: mriFirst?.product ?? null,
        us: { data: usForm, failed: !!us.error },
        tr: { data: trProducts.data, failed: !!trProducts.error },
        br: { data: brProducts.data, failed: !!brProducts.error },
        caDpd: { data: caProducts.data, failed: !!caProducts.error },
        usBla: { data: usBla.data, failed: !!usBla.error },
        usPurple: { data: usPurple.data, failed: !!usPurple.error },
        sa: { data: saProducts.data, failed: !!saProducts.error },
        national:
          row.key === "LA-CO"
            ? {
                key: "LA-CO",
                source: "INVIMA Código Único de Medicamentos (current and in-renewal registrations, datos.gov.co)",
                data: coProducts.data
                  ? coProducts.data.products.map((p) => ({
                      name: p.name,
                      holder: p.holder,
                      date: p.issued,
                      status: `${p.status}${p.registration ? ` · ${p.registration}` : ""}`,
                      detail: [p.form, p.route].filter(Boolean).join(", ").toLowerCase(),
                    }))
                  : null,
                failed: !!coProducts.error,
              }
            : undefined,
        canada: {
          data: canada,
          listed: hcReg.data?.patents ?? (hcReg.loaded ? [] : null),
          failed: !!hc.error,
          asOf: hc.data?.csp.asOf ?? null,
          live: hc.data?.source === "live",
          lapsed: caLapsed,
        },
      };
      out[row.key] = { extension: extensionCell(x), product: productCell(x) };
    }
    return out;
  }, [entry, today, info.patent, foundEp, family.data, family.error, spcByEp, eu, ema.data, ema.error, mriProducts, mriFirst, us.data, us.error, r, canada, hcReg.data, hcReg.loaded, hc.error, hc.data, caLapsed, trProducts.data, trProducts.error, brProducts.data, brProducts.error, caProducts.data, caProducts.error, coProducts.data, coProducts.error, usBla.data, usBla.error, usPurple.data, usPurple.error, saProducts.data, saProducts.error, firstApproval, aeEde.data, aeEde.error]);
  const loading =
    !molReady ||
    (needsFamily && !family.data && !family.error) ||
    (has("US") && !us.data && !us.error) ||
    (has("CA") && ((!hc.data && !hc.error) || !hcReg.loaded)) ||
    ((has("EU") || has("TR") || has("EEU")) && !ema.data && !ema.error) ||
    (has("TR") && !trProducts.loaded);

  return (
    <div className="space-y-5">

      {(
        <CountryPages
          rows={shown}
          focus={focus}
          coverage={coverage}
          today={today}
          loading={loading}
          moleculeLabel={info.kind === "combination" ? "Combination patent" : "Molecule patent"}
          report={{
            title: r.title,
            subtitle: `${r.ingredients.join(" + ")}${recordRouteGroup(r) ? ` · ${ROUTE_LABEL[recordRouteGroup(r)!]}` : ""}`,
            scope: CHOICE_LABEL[country],
          }}
          empty={
            loading
              ? "Loading the sources…"
              : !family.data
                ? "The patent families could not be loaded."
                : `${CHOICE_LABEL[country]}: no member of this medicine's patent families in the EPO data${country === "LA" ? " in any Latin American country" : ""} — nothing found that would block a generic.`
          }
        />
      )}

      {(
      <details className="rounded-[6px] border border-line bg-white">
        <summary className="cursor-pointer px-4 py-2.5 text-[13.5px] font-medium text-ink">Regulatory details</summary>
      <section className="space-y-3 border-t border-line p-4">
        {(has("EU") || has("EEU")) && (
          <Fold title="Europe" source="EMA medicines data">
            <EuRegulatory record={r} ema={ema} epar={epar.data} today={today} designations={orphanDesignations} />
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







/* ---------------- Türkiye / Europe (library) ---------------- */












/** EU regulatory data protection from the EMA list of centrally authorised medicines. */
function EuRegulatory({
  record,
  ema,
  epar,
  today,
  designations,
}: {
  record: LibraryRecord;
  ema: { data: EmaData | null; error: string | null };
  epar: EparTypes | null;
  today: string;
  designations: { data: OrphanDesignation[] | null; error: string | null; loaded: boolean };
}) {
  const p = ema.data ? euProtection(record.ingredients, ema.data, epar) : null;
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



