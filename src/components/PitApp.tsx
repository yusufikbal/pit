"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { historyKey, recordHistory, saveManualCase, type HistoryEntry } from "@/lib/history";
import { resultToManualCase } from "@/lib/manual/fromResult";
import type { ManualCase } from "@/lib/manual/model";
import { InvalidPatentNumberError, normalizePatentNumber } from "@/lib/patentNumber";
import type { ApiErrorBody, ApiResponse, PatentResult } from "@/lib/types";
import { AppealPanel } from "./AppealPanel";
import { ClaimsPanel } from "./ClaimsPanel";
import type { LatinResult, RegionId } from "@/lib/latin/buildLatin";
import type { GlobalRegion, GlobalResult } from "@/lib/services/globalService";
import { GLOBAL_REGION_LABEL, GlobalMode } from "./GlobalMode";
import { DrugMode, RegionSwitch, type DrugRegion } from "./DrugMode";
import { useLibrary } from "./useLibrary";
import { suggest } from "@/lib/library/search";
import { LatinMode, REGION_COPY } from "./LatinMode";
import { OPS_ACTIVITY_EVENT } from "./UsageMeter";
import { DataQualityNotice, ResultFooter, SiteFooter } from "./DataNotices";
import { ErrorState } from "./ErrorState";
import { HeroMotif } from "./HeroMotif";
import { HistoryList } from "./HistoryList";
import { HorizontalTimeline } from "./HorizontalTimeline";
import { LoadingState } from "./LoadingState";
import { Logo } from "./Logo";
import { ManualMode } from "./ManualMode";
import { ModeSwitch, type AppMode } from "./ModeSwitch";
import { OppositionPanel } from "./OppositionPanel";
import { PatentOverview } from "./PatentOverview";
import { PatentSearch } from "./PatentSearch";
import { ResultDeadlines } from "./ResultDeadlines";
import { SectionNav, type NavItem } from "./SectionNav";
import { SessionWatcher } from "./SessionWatcher";
import { inPage, pageUrl } from "./links";

type State =
  | { phase: "idle" }
  | { phase: "loading"; query: string; display: string }
  | { phase: "success"; query: string; data: PatentResult }
  | { phase: "error"; query: string; error: ApiErrorBody }
  | { phase: "manual"; query: string; initialCase: ManualCase | null; caseKey: string | null; nonce: number }
  | { phase: "region"; region: RegionId; query: string; nonce: number; initialData?: LatinResult | null }
  | { phase: "global"; query: string; regions: GlobalRegion[]; nonce: number; initialData?: GlobalResult | null }
  | { phase: "drug"; query: string; nonce: number; openLibrary?: boolean };

const DRUG_REGIONS: DrugRegion[] = ["ALL", "TR", "EU"];

const ALL_GLOBAL: GlobalRegion[] = ["europe", "canada", "latin"];
const GLOBAL_KEY = "pit.global.regions.v1";
/** URL parameters owned by the modes; cleared when switching. */
const CLEAR_URL = { q: null, demo: null, manual: null, latin: null, canada: null, global: null, regions: null, drug: null, region: null, library: null };

const REGION_MODES: RegionId[] = ["latin", "canada"];
const isRegion = (m: AppMode): m is RegionId => (REGION_MODES as string[]).includes(m);

const RESULT_SECTIONS: NavItem[] = [
  { id: "overview", label: "Overview", number: "01" },
  { id: "timeline", label: "Timeline", number: "02" },
  { id: "deadlines", label: "Time limits", number: "03" },
  { id: "opposition", label: "Opposition", number: "04" },
  { id: "appeal", label: "Appeal", number: "05" },
  { id: "claims", label: "Claims", number: "06" },
];

export function PitApp() {
  const [state, setState] = useState<State>({ phase: "idle" });
  const [searchKey, setSearchKey] = useState(0);
  /** Mode chosen on the home page: the home search runs in this mode (PIT Manual opens its own page). */
  const [homeMode, setHomeMode] = useState<"live" | RegionId | "global" | "drug">("live");
  /** PIT Drug Search: Global (TR + EU), TR or EU. */
  const [drugRegion, setDrugRegion] = useState<DrugRegion>("ALL");
  /** Drug Search the current page was opened from (for the way back). */
  const [fromDrug, setFromDrug] = useState<string | null>(null);
  const drugLib = useLibrary(homeMode === "drug");
  const [drugTyped, setDrugTyped] = useState("");
  const drugSuggestions = drugLib.library ? suggest(drugLib.library.records, drugTyped, 10) : [];
  /** Regions ticked for PIT Global (remembered in this browser). */
  const [globalRegions, setGlobalRegions] = useState<GlobalRegion[]>(ALL_GLOBAL);
  /** Last PIT Global summary, to go back to it without a new request. */
  const globalCache = useRef<GlobalResult | null>(null);
  /** Set while a page was opened from the PIT Global summary. */
  const [fromGlobal, setFromGlobal] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(GLOBAL_KEY) ?? "null") as GlobalRegion[] | null;
      if (Array.isArray(saved)) {
        const valid = ALL_GLOBAL.filter((r) => saved.includes(r));
        if (valid.length) setGlobalRegions(valid);
      }
    } catch {
      /* storage unavailable */
    }
  }, []);
  const toggleGlobalRegion = (r: GlobalRegion) => {
    setGlobalRegions((cur) => {
      const next = cur.includes(r) ? cur.filter((x) => x !== r) : ALL_GLOBAL.filter((x) => x === r || cur.includes(x));
      if (!next.length) return cur; // at least one region
      try {
        localStorage.setItem(GLOBAL_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  const controllerRef = useRef<AbortController | null>(null);
  const requestId = useRef(0);

  /** True while the page is being restored from the address (back / forward): no new history entry then. */
  const restoring = useRef(false);

  /**
   * Updates the address. A new page (another patent, mode or search) gets its own browser history
   * entry, so Back / Forward move between pages; small changes on the same page replace the entry.
   */
  const setUrl = (params: Record<string, string | null>, how: "push" | "replace" = "push") => {
    if (restoring.current) return;
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(params)) {
      if (v === null) url.searchParams.delete(k);
      else url.searchParams.set(k, v);
    }
    if (url.href === window.location.href) return;
    if (how === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  };

  const search = useCallback(async (input: string, opts: { push?: boolean } = {}) => {
    let display = input;
    try {
      display = normalizePatentNumber(input).display;
    } catch (e) {
      if (e instanceof InvalidPatentNumberError) {
        controllerRef.current?.abort();
        setState({ phase: "error", query: input, error: { code: "INVALID_PATENT_NUMBER", message: e.message } });
        return;
      }
    }

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const id = ++requestId.current;
    // Clear previous results immediately so data from two patents never mixes.
    setState({ phase: "loading", query: input, display });
    if (opts.push !== false) setUrl({ ...CLEAR_URL, q: display });

    try {
      const res = await fetch(`/api/patent?number=${encodeURIComponent(input)}`, { signal: controller.signal });
      let body: ApiResponse;
      try {
        body = (await res.json()) as ApiResponse;
      } catch {
        body = { ok: false, error: { code: "EPO_API_UNAVAILABLE", message: `Unexpected server response (HTTP ${res.status}).` } };
      }
      window.dispatchEvent(new Event(OPS_ACTIVITY_EVENT));
      if (id !== requestId.current) return; // a newer search started
      if (body.ok) {
        setState({ phase: "success", query: input, data: body.data });
        recordHistory({
          source: "live",
          number: body.data.patent.publicationNumber,
          title: body.data.patent.title,
          statusCode: body.data.status.code,
          statusLabel: body.data.status.label,
        });
      } else setState({ phase: "error", query: input, error: body.error });
    } catch (e) {
      if ((e as Error).name === "AbortError" || id !== requestId.current) return;
      setState({ phase: "error", query: input, error: { code: "EPO_API_UNAVAILABLE", message: "The PIT server could not be reached." } });
    }
  }, []);

  const openManual = useCallback((query: string, initialCase: ManualCase | null = null, caseKey: string | null = null) => {
    controllerRef.current?.abort();
    requestId.current++;
    setState({ phase: "manual", query, initialCase, caseKey, nonce: Date.now() });
    setUrl({ ...CLEAR_URL, manual: "1" });
    setFromGlobal(null);
    window.scrollTo({ top: 0 });
  }, []);

  const openRegion = useCallback((region: RegionId, query: string, initialData: LatinResult | null = null) => {
    controllerRef.current?.abort();
    requestId.current++;
    setHomeMode(region);
    setSearchKey((k) => k + 1);
    if (!initialData) setFromGlobal(null);
    setState({ phase: "region", region, query, nonce: Date.now(), initialData });
    setUrl({ ...CLEAR_URL, [region]: query });
    window.scrollTo({ top: 0 });
  }, []);

  const openGlobal = useCallback((query: string, regions: GlobalRegion[]) => {
    controllerRef.current?.abort();
    requestId.current++;
    setHomeMode("global");
    setSearchKey((k) => k + 1);
    setFromGlobal(null);
    let display = query;
    try {
      display = normalizePatentNumber(query).display;
    } catch {
      /* GlobalMode reports invalid numbers */
    }
    const c = globalCache.current;
    const cached = c && c.number === display && c.regions.join() === regions.join() ? c : null;
    setState({ phase: "global", query: display, regions, nonce: Date.now(), initialData: cached });
    setUrl({ ...CLEAR_URL, global: display, regions: regions.join(",") });
    window.scrollTo({ top: 0 });
  }, []);

  const openDrug = useCallback(
    (query: string, region?: DrugRegion, openLibrary = false) => {
      controllerRef.current?.abort();
      requestId.current++;
      setHomeMode("drug");
      setSearchKey((k) => k + 1);
      setFromGlobal(null);
      setFromDrug(null);
      if (region) setDrugRegion(region);
      const r = region ?? drugRegion;
      setState({ phase: "drug", query: query.trim(), nonce: Date.now(), openLibrary });
      setUrl({ ...CLEAR_URL, drug: query.trim() || "1", region: r === "ALL" ? null : r, library: openLibrary ? "1" : null });
      window.scrollTo({ top: 0 });
    },
    [drugRegion],
  );

  /** From the PIT Global summary to one region's page, with the data already retrieved. */
  const openFromGlobal = useCallback(
    (region: GlobalRegion, data: GlobalResult) => {
      globalCache.current = data;
      setFromGlobal(data.number);
      if (region === "europe") {
        const part = data.europe;
        if (!part?.ok) return;
        controllerRef.current?.abort();
        requestId.current++;
        setHomeMode("live");
        setSearchKey((k) => k + 1);
        setState({ phase: "success", query: data.number, data: part.data });
        setUrl({ ...CLEAR_URL, q: data.number });
        window.scrollTo({ top: 0 });
        recordHistory({
          source: "live",
          number: part.data.patent.publicationNumber,
          title: part.data.patent.title,
          statusCode: part.data.status.code,
          statusLabel: part.data.status.label,
        });
      } else {
        const part = data[region];
        if (part?.ok) openRegion(region, data.number, part.data);
      }
    },
    [openRegion],
  );

  const goHome = useCallback(() => {
    controllerRef.current?.abort();
    requestId.current++;
    setState({ phase: "idle" });
    setFromGlobal(null);
    setFromDrug(null);
    setSearchKey((k) => k + 1);
    if (!restoring.current && window.location.search) window.history.pushState(null, "", window.location.pathname);
  }, []);

  const openEntry = useCallback(
    (e: HistoryEntry) => {
      if (e.source === "manual") openManual("", null, e.key);
      else {
        setFromGlobal(null);
        setSearchKey((k) => k + 1);
        void search(e.number);
      }
    },
    [openManual, search],
  );

  const changeMode = (m: AppMode) => {
    if (m === "manual") {
      if (state.phase !== "manual") openManual(state.phase === "idle" || state.phase === "region" || state.phase === "global" ? "" : state.query);
      return;
    }
    if (m === "drug") {
      if (state.phase === "idle") setHomeMode("drug");
      else if (state.phase !== "drug") openDrug("");
      return;
    }
    // On the home page the switch only selects the mode for the search box.
    if (state.phase === "idle") {
      setHomeMode(m);
      return;
    }
    // Elsewhere: run the same number in the other mode, if there is one.
    const current =
      state.phase === "success" ? state.data.normalizedNumber : state.phase === "manual" || state.phase === "drug" ? "" : state.query;
    if (m === "global") {
      if (state.phase === "global") return;
      if (current) openGlobal(current, globalRegions);
      else {
        setHomeMode("global");
        goHome();
      }
      return;
    }
    // From the summary, a region with data already retrieved opens without a new request.
    if (state.phase === "global") {
      const g = globalCache.current;
      const target: GlobalRegion | null = m === "live" ? "europe" : isRegion(m) ? m : null;
      if (g && target && g.number === state.query && g[target]?.ok) {
        openFromGlobal(target, g);
        return;
      }
    }
    setFromGlobal(null);
    if (isRegion(m)) {
      if (state.phase === "region" && state.region === m) return;
      if (current) openRegion(m, current);
      else {
        setHomeMode(m);
        goHome();
      }
    } else {
      setHomeMode("live");
      if (state.phase !== "region" && state.phase !== "manual" && state.phase !== "global" && state.phase !== "drug") return;
      if (current) {
        setSearchKey((k) => k + 1);
        void search(current);
      } else goHome();
    }
  };

  /** Search in the selected mode (home page and header). */
  const runSearch = (v: string) => {
    if (state.phase === "drug" || (state.phase === "idle" && homeMode === "drug")) {
      openDrug(v);
      return;
    }
    setFromDrug(null);
    if (state.phase === "global" || (state.phase === "idle" && homeMode === "global")) openGlobal(v, globalRegions);
    else if (state.phase === "region") openRegion(state.region, v);
    else if (state.phase === "idle" && (homeMode === "latin" || homeMode === "canada")) openRegion(homeMode, v);
    else {
      setHomeMode("live");
      setFromGlobal(null);
      void search(v);
    }
  };

  /** Shows the page the address describes (on start, and on browser Back / Forward). */
  const applyUrl = () => {
    const params = new URL(window.location.href).searchParams;
    restoring.current = true;
    try {
      const d = params.get("drug");
      if (d !== null) {
        const rg = params.get("region") as DrugRegion | null;
        openDrug(d === "1" ? "" : d, rg && DRUG_REGIONS.includes(rg) ? rg : "ALL", params.get("library") === "1");
        return;
      }
      const g = params.get("global");
      if (g !== null) {
        const regs = (params.get("regions") ?? "").split(",").filter((r): r is GlobalRegion => (ALL_GLOBAL as string[]).includes(r));
        const regions = regs.length ? ALL_GLOBAL.filter((r) => regs.includes(r)) : ALL_GLOBAL;
        setGlobalRegions(regions);
        if (g && g !== "1") openGlobal(g, regions);
        else {
          goHome();
          setHomeMode("global");
        }
        return;
      }
      for (const region of REGION_MODES) {
        const v = params.get(region);
        if (v === null) continue;
        if (v && v !== "1") openRegion(region, v);
        else {
          goHome();
          setHomeMode(region);
        }
        return;
      }
      if (params.get("manual") === "1" || params.get("mode") === "manual") {
        openManual("");
        return;
      }
      const q = params.get("q");
      if (q) {
        setFromGlobal(null);
        setFromDrug(null);
        setSearchKey((k) => k + 1);
        void search(q, { push: false });
        return;
      }
      goHome();
    } finally {
      restoring.current = false;
    }
  };
  const applyUrlRef = useRef(applyUrl);
  applyUrlRef.current = applyUrl;

  useEffect(() => {
    const params = new URL(window.location.href).searchParams;
    if ([...params.keys()].length) applyUrlRef.current();
    const onPop = () => applyUrlRef.current();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const searched = state.phase !== "idle";
  const initial = state.phase === "idle" || state.phase === "manual" ? "" : state.query;
  const appMode: AppMode =
    state.phase === "manual"
      ? "manual"
      : state.phase === "region"
        ? state.region
        : state.phase === "global"
          ? "global"
          : state.phase === "drug"
            ? "drug"
          : state.phase === "idle"
            ? homeMode
            : "live";
  /** The EP number on screen, for jumping to the same patent in another panel. */
  const panelNumber: string | null =
    state.phase === "success"
      ? state.data.normalizedNumber
      : state.phase === "region" || state.phase === "global"
        ? (() => {
            try {
              return normalizePatentNumber(state.query).display;
            } catch {
              return null;
            }
          })()
        : null;
  const backToDrug = fromDrug !== null && ["success", "loading", "error"].includes(state.phase) ? fromDrug : null;
  const backToGlobal =
    fromGlobal && globalCache.current && (state.phase === "success" || state.phase === "region") ? globalCache.current : null;
  const ownSearch = state.phase === "manual";

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <SessionWatcher />
      {!searched ? (
        <>
          <section className="relative isolate flex min-h-[100svh] flex-col items-center overflow-hidden bg-[linear-gradient(180deg,#ffffff_0%,#ffffff_45%,#fff6ee_100%)] px-5">
            <HeroMotif />
            <div className="relative flex w-full max-w-[640px] flex-1 flex-col items-center justify-center pb-28">
              <div className="pit-rise" style={{ animationDelay: "40ms" }}>
                <Logo height={72} showTagline />
              </div>
              <div className="pit-rise mt-12 w-full" style={{ animationDelay: "140ms" }}>
                {homeMode === "drug" ? (
                  <PatentSearch
                    key={`drug-${searchKey}`}
                    initialValue=""
                    onSearch={runSearch}
                    placeholder="Enter an active ingredient or combination"
                    label="Active ingredient or combination"
                    suggestions={drugSuggestions}
                    onType={setDrugTyped}
                  />
                ) : (
                  <PatentSearch key={searchKey} initialValue="" onSearch={runSearch} />
                )}
              </div>
              <div className="pit-rise mt-6" style={{ animationDelay: "240ms" }}>
                <ModeSwitch mode={appMode} onChange={changeMode} />
                {homeMode === "global" && <GlobalRegionPicker selected={globalRegions} onToggle={toggleGlobalRegion} />}
                {homeMode === "drug" && (
                  <div className="pit-fade-down mt-4 flex flex-col items-center gap-3">
                    <RegionSwitch value={drugRegion} onChange={setDrugRegion} light />
                    <button
                      type="button"
                      onClick={() => openDrug("", undefined, true)}
                      className="relative z-10 rounded-full bg-white/80 px-3 py-1 text-[13px] font-medium text-mute underline-offset-4 backdrop-blur-sm hover:text-ink hover:underline"
                    >
                      Drug patent library · upload / update the Excel
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>
          <div className="mx-auto w-full max-w-[720px] px-5 py-16">
            <HistoryList onOpen={openEntry} />
          </div>
        </>
      ) : (
        <>
          <header className="pit-fade-down sticky top-0 z-30 border-b border-black/[0.06] bg-white/90 backdrop-blur-md">
            <div className="mx-auto flex h-auto max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-5 py-2.5 sm:px-8 md:h-16 md:flex-nowrap md:py-0">
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- in-page navigation; the address is for new tabs */}
              <a
                href="/"
                onClick={inPage(goHome)}
                aria-label="PIT home"
                className="shrink-0 rounded-[4px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange"
              >
                <Logo height={26} />
              </a>
              <div className="order-3 w-full md:order-none md:flex md:flex-1 md:justify-center">
                {state.phase === "success" ? (
                  <SectionNav items={RESULT_SECTIONS} />
                ) : state.phase === "manual" ? (
                  <p className="hidden text-[14px] font-medium text-ink/70 md:block">Manual entry</p>
                ) : state.phase === "region" ? (
                  <p className="hidden text-[14px] font-medium text-ink/70 md:block">{REGION_COPY[state.region].title}</p>
                ) : state.phase === "global" ? (
                  <p className="hidden text-[14px] font-medium text-ink/70 md:block">Global summary</p>
                ) : state.phase === "drug" ? (
                  <p className="hidden text-[14px] font-medium text-ink/70 md:block">Drug Search</p>
                ) : null}
              </div>
              <div className="ml-auto flex max-w-full min-w-0 items-center gap-3 md:shrink-0">
                {!ownSearch && (
                  <div className="hidden w-[230px] lg:block">
                    <PatentSearch key={searchKey} initialValue={initial} onSearch={runSearch} compact
                      {...(state.phase === "drug"
                        ? { placeholder: "Active ingredient", label: "Active ingredient or combination", suggestions: drugSuggestions, onType: setDrugTyped }
                        : {})}
                    />
                  </div>
                )}
                <ModeSwitch mode={appMode} onChange={changeMode} showNote={false} />
              </div>
            </div>
            {!ownSearch && (
              <div className="mx-auto max-w-6xl px-5 pb-2.5 sm:px-8 lg:hidden">
                <PatentSearch key={`m-${searchKey}`} initialValue={initial} onSearch={runSearch} compact
                      {...(state.phase === "drug"
                        ? { placeholder: "Active ingredient", label: "Active ingredient or combination", suggestions: drugSuggestions, onType: setDrugTyped }
                        : {})}
                    />
              </div>
            )}
            {backToDrug !== null && (
              <div className="border-t border-black/[0.06] bg-[#0E1015] text-white">
                <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-2 text-[13px] sm:px-8">
                  <span className="text-white/60">
                    Opened from <span className="font-semibold text-[#F9C98F]">PIT Drug Search</span>
                    {backToDrug ? ` · ${backToDrug}` : ""}
                  </span>
                  <a
                    href={pageUrl.drug(backToDrug, drugRegion)}
                    onClick={inPage(() => openDrug(backToDrug))}
                    className="font-medium text-white underline-offset-4 hover:underline"
                  >
                    ← Back to Drug Search
                  </a>
                </div>
              </div>
            )}
            {backToGlobal && (
              <div className="border-t border-black/[0.06] bg-[#0E1015] text-white">
                <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-2 text-[13px] sm:px-8">
                  <span className="text-white/60">
                    Opened from <span className="font-semibold text-[#F9C98F]">PIT Global</span> · {backToGlobal.number}
                  </span>
                  <a
                    href={pageUrl.global(backToGlobal.number, backToGlobal.regions)}
                    onClick={inPage(() => openGlobal(backToGlobal.number, backToGlobal.regions))}
                    className="font-medium text-white underline-offset-4 hover:underline"
                  >
                    ← Back to the summary
                  </a>
                </div>
              </div>
            )}
            {panelNumber && !backToGlobal && (
              <PanelBar
                number={panelNumber}
                current={state.phase === "region" ? state.region : state.phase === "global" ? "global" : "europe"}
                onGo={(target) => {
                  if (target === "europe") {
                    setHomeMode("live");
                    setFromGlobal(null);
                    setSearchKey((k) => k + 1);
                    void search(panelNumber);
                  } else if (target === "global") openGlobal(panelNumber, globalRegions);
                  else openRegion(target, panelNumber);
                }}
                globalRegions={globalRegions}
              />
            )}
          </header>

          <main className="flex-1" aria-live="polite">
            {state.phase === "loading" && (
              <div className="mx-auto max-w-6xl px-5 sm:px-8">
                <LoadingState number={state.display} />
              </div>
            )}
            {state.phase === "error" && (
              <div className="mx-auto max-w-6xl px-5 py-24 sm:px-8">
                <ErrorState error={state.error} onRetry={() => void search(state.query)} onManual={() => openManual(state.query)} />
              </div>
            )}
            {state.phase === "manual" && (
              <div>
                <ManualMode
                  key={state.nonce}
                  prefill={state.query}
                  initialCase={state.initialCase}
                  caseKey={state.caseKey}
                  onBack={goHome}
                  onOpenEntry={openEntry}
                />
              </div>
            )}
            {state.phase === "region" && (
              <LatinMode
                region={state.region}
                key={state.nonce}
                initialQuery={state.query}
                initialData={state.initialData}
                onQuery={(display) => {
                  setFromGlobal(null);
                  setUrl({ ...CLEAR_URL, [state.region]: display }, "replace");
                }}
              />
            )}
            {state.phase === "drug" && (
              <DrugMode
                key={state.nonce}
                query={state.query}
                openLibrary={state.openLibrary}
                region={drugRegion}
                onRegion={(r) => {
                  setDrugRegion(r);
                  setUrl({ region: r === "ALL" ? null : r }, "replace");
                }}
                onOpenEp={(ep) => {
                  const q = state.query;
                  setHomeMode("live");
                  setSearchKey((k) => k + 1);
                  setFromDrug(q);
                  void search(ep);
                }}
              />
            )}
            {state.phase === "global" && (
              <GlobalMode
                key={state.nonce}
                query={state.query}
                regions={state.regions}
                initialData={state.initialData}
                onLoaded={(data) => {
                  globalCache.current = data;
                }}
                onOpen={openFromGlobal}
              />
            )}
            {state.phase === "success" && (
              <div key={state.data.retrievedAt + state.data.normalizedNumber}>
                <section
                  id="overview"
                  aria-label="Overview"
                  className="relative isolate scroll-mt-[150px] overflow-hidden bg-ink text-white md:scroll-mt-[72px]"
                >
                  <div className="pointer-events-none absolute -top-40 -right-40 -z-10 size-[520px] rounded-full bg-orange/20 blur-[120px]" aria-hidden />
                  <div className="mx-auto max-w-6xl space-y-10 px-5 pt-14 pb-16 sm:px-8 sm:pt-16 sm:pb-20">
                    <PatentOverview result={state.data} />
                  </div>
                </section>
                {state.data.dataQuality.missing.length + state.data.dataQuality.warnings.length > 0 && (
                  <div className="mx-auto max-w-6xl px-5 pt-8 sm:px-8">
                    <DataQualityNotice result={state.data} />
                  </div>
                )}
                <HorizontalTimeline result={state.data} number="02" tone="white" />
                <ResultDeadlines
                  result={state.data}
                  number="03"
                  tone="sand"
                  onEdit={() => {
                    const c = resultToManualCase(state.data);
                    const key = historyKey("manual", c.publicationNumber);
                    saveManualCase(key, c);
                    openManual("", c, key);
                  }}
                />
                <OppositionPanel result={state.data} number="04" tone="desk" />
                <AppealPanel result={state.data} number="05" tone="desk" />
                <ClaimsPanel result={state.data} number="06" tone="desk" />
                <div className="mx-auto max-w-6xl px-5 pt-6 pb-2 sm:px-8">
                  <ResultFooter result={state.data} />
                </div>
              </div>
            )}
          </main>
        </>
      )}
      <SiteFooter />
    </div>
  );
}

/** PIT Global: which regions to include (home page, below the mode switch). */
function GlobalRegionPicker({ selected, onToggle }: { selected: GlobalRegion[]; onToggle: (r: GlobalRegion) => void }) {
  return (
    <fieldset className="pit-fade-down mt-4 flex flex-col items-center">
      <legend className="sr-only">Regions to include in PIT Global</legend>
      <div className="flex flex-wrap justify-center gap-2">
        {(["europe", "canada", "latin"] as GlobalRegion[]).map((r) => {
          const on = selected.includes(r);
          return (
            <label
              key={r}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                on ? "border-ink bg-ink text-white" : "border-black/15 bg-white text-mute hover:border-ink/40 hover:text-ink"
              }`}
            >
              <input type="checkbox" checked={on} onChange={() => onToggle(r)} className="sr-only" />
              <span
                className={`grid size-4 place-items-center rounded-full text-[10px] ${on ? "bg-[#F07F22] text-white" : "border border-black/25"}`}
                aria-hidden
              >
                {on ? "✓" : ""}
              </span>
              {GLOBAL_REGION_LABEL[r].name}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

type PanelTarget = "europe" | "canada" | "latin" | "global";

/** The same patent in the other panels: one click (or a new tab) away. */
function PanelBar({
  number,
  current,
  onGo,
  globalRegions,
}: {
  number: string;
  current: PanelTarget;
  onGo: (t: PanelTarget) => void;
  globalRegions: GlobalRegion[];
}) {
  const items: { t: PanelTarget; label: string; href: string }[] = [
    { t: "europe", label: "PIT Europe", href: pageUrl.europe(number) },
    { t: "canada", label: "PIT Canada", href: pageUrl.canada(number) },
    { t: "latin", label: "PIT Latin", href: pageUrl.latin(number) },
    { t: "global", label: "PIT Global", href: pageUrl.global(number, globalRegions) },
  ];
  return (
    <nav aria-label={`${number} in other panels`} className="border-t border-black/[0.06] bg-[#FAF9F7]">
      <div className="mx-auto flex max-w-6xl items-center gap-x-1 gap-y-1 overflow-x-auto px-5 py-1.5 text-[12.5px] sm:px-8">
        <span className="mr-2 shrink-0 font-medium text-ink tabular">{number.replace(/^EP(\d{7})([AB]\d)?$/, (_m, n, k) => `EP ${n}${k ? ` ${k}` : ""}`)}</span>
        {items.map((i) =>
          i.t === current ? (
            <span key={i.t} aria-current="page" className="shrink-0 rounded-full bg-ink px-2.5 py-0.5 font-medium text-white">
              {i.label}
            </span>
          ) : (
            <a
              key={i.t}
              href={i.href}
              onClick={inPage(() => onGo(i.t))}
              className="shrink-0 rounded-full px-2.5 py-0.5 text-mute transition-colors hover:bg-black/[0.05] hover:text-ink"
            >
              {i.label}
            </a>
          ),
        )}
      </div>
    </nav>
  );
}
