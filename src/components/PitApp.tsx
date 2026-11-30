"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { historyKey, recordHistory, saveManualCase, type HistoryEntry } from "@/lib/history";
import { resultToManualCase } from "@/lib/manual/fromResult";
import type { ManualCase } from "@/lib/manual/model";
import { InvalidPatentNumberError, normalizePatentNumber } from "@/lib/patentNumber";
import type { ApiErrorBody, ApiResponse, PatentResult } from "@/lib/types";
import { AppealPanel } from "./AppealPanel";
import { DataQualityNotice, ResultFooter } from "./DataNotices";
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

type State =
  | { phase: "idle" }
  | { phase: "loading"; query: string; display: string; mode: DataMode }
  | { phase: "success"; query: string; data: PatentResult; mode: DataMode }
  | { phase: "error"; query: string; error: ApiErrorBody; mode: DataMode }
  | { phase: "manual"; query: string; initialCase: ManualCase | null; caseKey: string | null; nonce: number };

const MODE_KEY = "pit.mode.v1";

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

  return (
    <div className="min-h-screen">
      {mode === "demo" && state.phase !== "manual" && (
        <div className="bg-[#8A5A16] px-4 py-1.5 text-center text-[12px] font-medium tracking-wide text-white">
          DEMO MODE — sample data only, not live European Patent Register data
        </div>
      )}
      <div
        className="transition-[padding] duration-500 ease-[cubic-bezier(0.2,0.7,0.2,1)]"
        style={{ paddingTop: searched ? 24 : "max(40px, calc(42vh - 150px))" }}
      >
        <div className="mx-auto flex max-w-2xl flex-col items-center px-4">
          <button
            type="button"
            onClick={goHome}
            aria-label="PIT home"
            className="origin-center rounded transition-transform duration-500 ease-[cubic-bezier(0.2,0.7,0.2,1)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-blue"
            style={{ transform: searched ? "scale(0.62)" : "scale(1)" }}
            tabIndex={searched ? 0 : -1}
          >
            <Logo height={60} showTagline />
          </button>
          <div className={`w-full transition-[margin] duration-500 ${searched ? "-mt-3" : "mt-9"}`}>
            <PatentSearch key={searchKey} initialValue={initial} onSearch={(v) => void search(v, mode)} compact={searched} />
          </div>
          <div className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-2 ${searched ? "mt-2.5" : "mt-5"}`}>
            <ModeSwitch
              mode={mode}
              onChange={(m) => {
                setMode(m);
                if (state.phase === "success" || state.phase === "error") {
                  // Re-run the current query in the newly chosen mode; never mix modes.
                  void search(state.query, m);
                }
              }}
            />
            {state.phase !== "manual" && (
              <button
                type="button"
                onClick={() => openManual(state.phase === "idle" ? "" : state.query)}
                className="text-[12.5px] text-slate-400 underline decoration-line underline-offset-4 transition-colors hover:text-navy"
              >
                Enter dates manually
              </button>
            )}
          </div>
        </div>

        {state.phase === "idle" && (
          <div className="mx-auto mt-10 flex max-w-2xl flex-col gap-6 px-4 pb-16">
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
        )}
      </div>

      {searched && (
        <main className="mx-auto mt-8 max-w-6xl px-4 sm:px-6" aria-live="polite">
          {state.phase === "loading" && <LoadingState number={state.display} demo={state.mode === "demo"} />}
          {state.phase === "error" && (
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
          )}
          {state.phase === "manual" && (
            <ManualMode
              key={state.nonce}
              prefill={state.query}
              initialCase={state.initialCase}
              caseKey={state.caseKey}
              onBack={goHome}
              onOpenEntry={openEntry}
            />
          )}
          {state.phase === "success" && (
            <div key={state.data.retrievedAt + state.data.normalizedNumber} className="space-y-5 pit-fade-up">
              {state.data.dataSource === "demo" && <DemoBanner result={state.data} />}
              <PatentOverview result={state.data} />
              <DataQualityNotice result={state.data} />
              <HorizontalTimeline result={state.data} />
              <ResultDeadlines
                result={state.data}
                onEdit={() => {
                  const c = resultToManualCase(state.data);
                  const key = historyKey("manual", c.publicationNumber);
                  saveManualCase(key, c);
                  openManual("", c, key);
                }}
              />
              <OppositionPanel result={state.data} />
              <AppealPanel result={state.data} />
              <ResultFooter result={state.data} />
            </div>
          )}
        </main>
      )}
    </div>
  );
}
