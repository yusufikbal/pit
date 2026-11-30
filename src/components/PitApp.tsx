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
    <div className="flex min-h-screen flex-col bg-white">
      {!searched ? (
        <div className="flex flex-1 flex-col items-center px-5">
          <div className="flex w-full max-w-[640px] flex-col items-center" style={{ paddingTop: "max(56px, calc(34vh - 140px))" }}>
            <Logo height={64} showTagline />
            <div className="mt-12 w-full">
              <PatentSearch key={searchKey} initialValue="" onSearch={(v) => void search(v, mode)} />
            </div>
            <div className="mt-6 flex flex-col items-center gap-5">
              <ModeSwitch mode={mode} onChange={changeMode} />
              <button
                type="button"
                onClick={() => openManual("")}
                className="rounded-[4px] px-3 py-1.5 text-[14px] font-medium text-mute transition-colors hover:bg-black/[0.05] hover:text-ink"
              >
                Enter dates manually
              </button>
            </div>
          </div>
          <div className="mt-16 flex w-full max-w-[720px] flex-col gap-12 pb-20">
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
          <header className="pit-fade-down sticky top-0 z-30 bg-white/95 backdrop-blur-sm">
            <div className="mx-auto flex h-auto max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-5 py-2.5 sm:px-8 md:h-14 md:flex-nowrap md:py-0">
              <button
                type="button"
                onClick={goHome}
                aria-label="PIT home"
                className="shrink-0 rounded-[4px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange"
              >
                <Logo height={24} />
              </button>
              <div className="order-3 w-full md:order-none md:flex md:flex-1 md:justify-center">
                {state.phase === "success" ? (
                  <SectionNav items={RESULT_SECTIONS} />
                ) : (
                  <p className="hidden text-[14px] font-medium text-ink/80 md:block">Patent İtiraz Takip</p>
                )}
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-2">
                <div className="hidden w-[220px] lg:block">
                  <PatentSearch key={searchKey} initialValue={initial} onSearch={(v) => void search(v, mode)} compact />
                </div>
                <ModeSwitch mode={mode} onChange={changeMode} showNote={false} />
                {state.phase !== "manual" && <TextButton onClick={() => openManual(state.query)}>Manual</TextButton>}
              </div>
            </div>
            <div className="mx-auto max-w-6xl px-5 pb-2.5 sm:px-8 lg:hidden">
              <PatentSearch key={`m-${searchKey}`} initialValue={initial} onSearch={(v) => void search(v, mode)} compact />
            </div>
          </header>

          <main className="flex-1" aria-live="polite">
            {state.phase === "loading" && (
              <div className="mx-auto max-w-6xl px-5 sm:px-8">
                <LoadingState number={state.display} demo={state.mode === "demo"} />
              </div>
            )}
            {state.phase === "error" && (
              <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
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
              <div className="mx-auto max-w-6xl px-5 pt-12 sm:px-8">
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
                {state.data.dataSource === "demo" && <DemoBanner result={state.data} />}
                <section id="overview" aria-label="Overview" className="scroll-mt-[150px] bg-white pt-14 pb-16 sm:pb-20 md:scroll-mt-[72px]">
                  <div className="mx-auto max-w-6xl space-y-10 px-5 sm:px-8">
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
                <div className="mx-auto max-w-6xl px-5 pb-6 sm:px-8">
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
