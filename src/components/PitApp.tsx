"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { historyKey, recordHistory, saveManualCase, type HistoryEntry } from "@/lib/history";
import { resultToManualCase } from "@/lib/manual/fromResult";
import type { ManualCase } from "@/lib/manual/model";
import { InvalidPatentNumberError, normalizePatentNumber } from "@/lib/patentNumber";
import type { ApiErrorBody, ApiResponse, PatentResult } from "@/lib/types";
import { AppealPanel } from "./AppealPanel";
import { DataQualityNotice, ResultFooter, SiteFooter } from "./DataNotices";
import { DemoBanner, DemoCatalog } from "./DemoNotice";
import { ErrorState } from "./ErrorState";
import { HistoryList } from "./HistoryList";
import { HorizontalTimeline } from "./HorizontalTimeline";
import { LoadingState } from "./LoadingState";
import { Logo } from "./Logo";
import { ManualMode } from "./ManualMode";
import { ModeSwitch, type DataMode } from "./ModeSwitch";
import { OppositionPanel } from "./OppositionPanel";
import { PatentOverview } from "./PatentOverview";
import { PatentSearch } from "./PatentSearch";
import { ResultDeadlines } from "./ResultDeadlines";
import { SectionNav, type NavItem } from "./SectionNav";
import { TextButton } from "./Section";

type State =
  | { phase: "idle" }
  | { phase: "loading"; query: string; display: string; mode: DataMode }
  | { phase: "success"; query: string; data: PatentResult; mode: DataMode }
  | { phase: "error"; query: string; error: ApiErrorBody; mode: DataMode }
  | { phase: "manual"; query: string; initialCase: ManualCase | null; caseKey: string | null; nonce: number };

const MODE_KEY = "pit.mode.v1";

const RESULT_SECTIONS: NavItem[] = [
  { id: "overview", label: "Overview", number: "01" },
  { id: "timeline", label: "Timeline", number: "02" },
  { id: "deadlines", label: "Time limits", number: "03" },
  { id: "opposition", label: "Opposition", number: "04" },
  { id: "appeal", label: "Appeal", number: "05" },
];

export function PitApp() {
  const [state, setState] = useState<State>({ phase: "idle" });
  const [mode, setModeState] = useState<DataMode>("live");
  const [searchKey, setSearchKey] = useState(0);
  const controllerRef = useRef<AbortController | null>(null);
  const requestId = useRef(0);

  const setUrl = (params: Record<string, string | null>) => {
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(params)) {
      if (v === null) url.searchParams.delete(k);
      else url.searchParams.set(k, v);
    }
    window.history.replaceState(null, "", url);
  };

  const setMode = useCallback((m: DataMode) => {
    setModeState(m);
    try {
      window.localStorage.setItem(MODE_KEY, m);
    } catch {
      /* ignore */
    }
  }, []);

  const search = useCallback(async (input: string, searchMode: DataMode, opts: { push?: boolean } = {}) => {
    let display = input;
    try {
      display = normalizePatentNumber(input).display;
    } catch (e) {
      if (e instanceof InvalidPatentNumberError) {
        controllerRef.current?.abort();
        setState({ phase: "error", query: input, mode: searchMode, error: { code: "INVALID_PATENT_NUMBER", message: e.message } });
        return;
      }
    }

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const id = ++requestId.current;
    // Clear previous results immediately so data from two patents never mixes.
    setState({ phase: "loading", query: input, display, mode: searchMode });
    if (opts.push !== false) setUrl({ manual: null, q: display, demo: searchMode === "demo" ? "1" : null });

    try {
      const res = await fetch(`/api/patent?number=${encodeURIComponent(input)}&mode=${searchMode}`, { signal: controller.signal });
      let body: ApiResponse;
      try {
        body = (await res.json()) as ApiResponse;
      } catch {
        body = { ok: false, error: { code: "EPO_API_UNAVAILABLE", message: `Unexpected server response (HTTP ${res.status}).` } };
      }
      if (id !== requestId.current) return; // a newer search started
      if (body.ok) {
        setState({ phase: "success", query: input, data: body.data, mode: searchMode });
        recordHistory({
          source: searchMode,
          number: body.data.patent.publicationNumber,
          title: body.data.patent.title,
          statusCode: body.data.status.code,
          statusLabel: body.data.status.label,
        });
      } else setState({ phase: "error", query: input, error: body.error, mode: searchMode });
    } catch (e) {
      if ((e as Error).name === "AbortError" || id !== requestId.current) return;
      setState({ phase: "error", query: input, mode: searchMode, error: { code: "EPO_API_UNAVAILABLE", message: "The PIT server could not be reached." } });
    }
  }, []);

  const openManual = useCallback((query: string, initialCase: ManualCase | null = null, caseKey: string | null = null) => {
    controllerRef.current?.abort();
    requestId.current++;
    setState({ phase: "manual", query, initialCase, caseKey, nonce: Date.now() });
    setUrl({ q: null, demo: null, manual: "1" });
  }, []);

  const goHome = useCallback(() => {
    controllerRef.current?.abort();
    requestId.current++;
    setState({ phase: "idle" });
    setSearchKey((k) => k + 1);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const openEntry = useCallback(
    (e: HistoryEntry) => {
      if (e.source === "manual") {
        openManual("", null, e.key);
      } else {
        setMode(e.source);
        setSearchKey((k) => k + 1);
        void search(e.number, e.source);
      }
    },
    [openManual, search, setMode],
  );

  // Initial state from URL (?q=…&demo=1, ?manual=1) and the remembered mode.
  useEffect(() => {
    const params = new URL(window.location.href).searchParams;
    let m: DataMode = "live";
    try {
      if (window.localStorage.getItem(MODE_KEY) === "demo") m = "demo";
    } catch {
      /* ignore */
    }
    if (params.get("demo") === "1") m = "demo";
    if (params.get("demo") === "0") m = "live";
    setModeState(m);
    if (params.get("manual") === "1" || params.get("mode") === "manual") {
      setState({ phase: "manual", query: "", initialCase: null, caseKey: null, nonce: Date.now() });
      return;
    }
    const q = params.get("q");
    if (q) {
      setSearchKey((k) => k + 1);
      void search(q, m, { push: false });
    }
  }, [search]);

  const searched = state.phase !== "idle";
  const initial = state.phase === "idle" || state.phase === "manual" ? "" : state.query;
  const changeMode = (m: DataMode) => {
    setMode(m);
    if (state.phase === "success" || state.phase === "error") {
      // Re-run the current query in the newly chosen mode; never mix modes.
      void search(state.query, m);
    }
  };

  return (
    <div className={`flex min-h-screen flex-col `}>
      {!searched ? (
        <div className="flex flex-1 flex-col items-center px-4" style={{ paddingTop: "max(48px, calc(38vh - 150px))" }}>
          <Logo height={58} showTagline />
          <div className="mt-10 w-full max-w-[620px]">
            <PatentSearch key={searchKey} initialValue="" onSearch={(v) => void search(v, mode)} />
          </div>
          <div className="mt-4 flex w-full max-w-[620px] flex-wrap items-start justify-between gap-3">
            <ModeSwitch mode={mode} onChange={changeMode} />
            <TextButton onClick={() => openManual("")}>Enter dates manually</TextButton>
          </div>
          <div className="mt-12 flex w-full max-w-[620px] flex-col gap-10 pb-16">
            {mode === "demo" && (
              <DemoCatalog
                onPick={(n) => {
                  setSearchKey((k) => k + 1);
                  void search(n, "demo");
                }}
              />
            )}
            <HistoryList onOpen={openEntry} />
          </div>
        </div>
      ) : (
        <>
          <header className="pit-fade-down sticky top-0 z-30 border-b border-line bg-white">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
              <button
                type="button"
                onClick={goHome}
                aria-label="PIT home"
                className="flex items-center gap-3 rounded focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange"
              >
                <Logo height={28} />
                <span className="hidden border-l border-line pl-3 text-[12.5px] text-stone-500 md:inline">Patent İtiraz Takip</span>
              </button>
              <div className="order-3 w-full md:order-none md:w-auto md:max-w-[380px] md:flex-1">
                <PatentSearch key={searchKey} initialValue={initial} onSearch={(v) => void search(v, mode)} compact />
              </div>
              <div className="ml-auto flex items-center gap-5">
                <ModeSwitch mode={mode} onChange={changeMode} showNote={false} />
                {state.phase !== "manual" && <TextButton onClick={() => openManual(state.query)}>Manual entry</TextButton>}
              </div>
            </div>
            {state.phase === "success" && (
              <div className="mx-auto max-w-6xl px-4 sm:px-6">
                <SectionNav items={RESULT_SECTIONS} />
              </div>
            )}
          </header>

          <main className="flex-1" aria-live="polite">
            {state.phase === "loading" && (
              <div className="mx-auto max-w-6xl px-4 sm:px-6">
                <LoadingState number={state.display} demo={state.mode === "demo"} />
              </div>
            )}
            {state.phase === "error" && (
              <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
                <ErrorState
                  error={state.error}
                  onRetry={() => void search(state.query, state.mode)}
                  onManual={() => openManual(state.query)}
                  onDemo={
                    state.mode === "live"
                      ? () => {
                          setMode("demo");
                          setState({ phase: "idle" });
                          setSearchKey((k) => k + 1);
                          setUrl({ q: null, demo: "1" });
                        }
                      : undefined
                  }
                />
              </div>
            )}
            {state.phase === "manual" && (
              <div className="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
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
            {state.phase === "success" && (
              <div key={state.data.retrievedAt + state.data.normalizedNumber} className="pit-fade-up">
                <section id="overview" aria-label="Overview" className="scroll-mt-[210px] md:scroll-mt-[124px] bg-white pt-10 pb-14 sm:pb-16">
                  <div className="mx-auto max-w-6xl space-y-8 px-4 sm:px-6">
                    {state.data.dataSource === "demo" && <DemoBanner result={state.data} />}
                    <p className="font-mono text-[12.5px] tracking-[0.06em] text-orange-text">§ 01 · Overview</p>
                    <PatentOverview result={state.data} />
                    <DataQualityNotice result={state.data} />
                  </div>
                </section>
                <HorizontalTimeline result={state.data} number="02" tone="sand" />
                <ResultDeadlines
                  result={state.data}
                  number="03"
                  tone="white"
                  onEdit={() => {
                    const c = resultToManualCase(state.data);
                    const key = historyKey("manual", c.publicationNumber);
                    saveManualCase(key, c);
                    openManual("", c, key);
                  }}
                />
                <OppositionPanel result={state.data} number="04" tone="sand" />
                <AppealPanel result={state.data} number="05" tone="white" />
                <div className="mx-auto max-w-6xl px-4 pb-4 sm:px-6">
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
