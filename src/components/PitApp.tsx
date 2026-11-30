"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { normalizePatentNumber, InvalidPatentNumberError } from "@/lib/patentNumber";
import type { ApiErrorBody, ApiResponse, PatentResult } from "@/lib/types";
import { AppealPanel } from "./AppealPanel";
import { DataQualityNotice, MockBanner, ResultFooter } from "./DataNotices";
import { ErrorState } from "./ErrorState";
import { HorizontalTimeline } from "./HorizontalTimeline";
import { LoadingState } from "./LoadingState";
import { Logo } from "./Logo";
import { ManualMode } from "./ManualMode";
import { OppositionPanel } from "./OppositionPanel";
import { PatentOverview } from "./PatentOverview";
import { PatentSearch } from "./PatentSearch";

type State =
  | { phase: "idle" }
  | { phase: "loading"; query: string; display: string }
  | { phase: "success"; query: string; data: PatentResult }
  | { phase: "error"; query: string; error: ApiErrorBody }
  | { phase: "manual"; query: string };

export function PitApp() {
  const [state, setState] = useState<State>({ phase: "idle" });
  const [searchKey, setSearchKey] = useState(0);
  const controllerRef = useRef<AbortController | null>(null);
  const requestId = useRef(0);

  const search = useCallback(async (input: string, opts: { push?: boolean } = {}) => {
    // Validate locally first (same rules as the server).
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

    if (opts.push !== false) {
      const url = new URL(window.location.href);
      url.searchParams.delete("mode");
      url.searchParams.set("q", display);
      window.history.replaceState(null, "", url);
    }

    try {
      const res = await fetch(`/api/patent?number=${encodeURIComponent(input)}`, { signal: controller.signal });
      let body: ApiResponse;
      try {
        body = (await res.json()) as ApiResponse;
      } catch {
        body = { ok: false, error: { code: "EPO_API_UNAVAILABLE", message: `Unexpected server response (HTTP ${res.status}).` } };
      }
      if (id !== requestId.current) return; // a newer search started
      if (body.ok) setState({ phase: "success", query: input, data: body.data });
      else setState({ phase: "error", query: input, error: body.error });
    } catch (e) {
      if ((e as Error).name === "AbortError" || id !== requestId.current) return;
      setState({
        phase: "error",
        query: input,
        error: { code: "EPO_API_UNAVAILABLE", message: "The PIT server could not be reached." },
      });
    }
  }, []);

  const openManual = useCallback((query: string) => {
    controllerRef.current?.abort();
    requestId.current++;
    setState({ phase: "manual", query });
    const url = new URL(window.location.href);
    url.searchParams.delete("q");
    url.searchParams.set("mode", "manual");
    window.history.replaceState(null, "", url);
  }, []);

  // Support shareable links: /?q=EP3689365B1 and /?mode=manual
  useEffect(() => {
    const params = new URL(window.location.href).searchParams;
    if (params.get("mode") === "manual") {
      setState({ phase: "manual", query: "" });
      return;
    }
    const q = params.get("q");
    if (q) {
      setSearchKey((k) => k + 1);
      void search(q, { push: false });
    }
  }, [search]);

  const searched = state.phase !== "idle";
  const initial = state.phase === "idle" || state.phase === "manual" ? "" : state.query;

  return (
    <div className="min-h-screen">
      <div
        className="transition-[padding] duration-500 ease-[cubic-bezier(0.2,0.7,0.2,1)]"
        style={{ paddingTop: searched ? 28 : "max(48px, calc(50vh - 150px))" }}
      >
        <div className="mx-auto flex max-w-2xl flex-col items-center px-4">
          <button
            type="button"
            onClick={() => {
              controllerRef.current?.abort();
              requestId.current++;
              setState({ phase: "idle" });
              setSearchKey((k) => k + 1);
              window.history.replaceState(null, "", window.location.pathname);
            }}
            aria-label="PIT home"
            className="origin-center transition-transform duration-500 ease-[cubic-bezier(0.2,0.7,0.2,1)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-blue rounded"
            style={{ transform: searched ? "scale(0.62)" : "scale(1)" }}
            tabIndex={searched ? 0 : -1}
          >
            <Logo height={60} showTagline />
          </button>
          <div className={`w-full transition-[margin] duration-500 ${searched ? "-mt-3" : "mt-9"}`}>
            <PatentSearch key={searchKey} initialValue={initial} onSearch={(v) => void search(v)} compact={searched} />
          </div>
          {state.phase !== "manual" && (
            <button
              type="button"
              onClick={() => openManual(state.phase === "idle" ? "" : state.query)}
              className={`text-[12.5px] text-slate-400 underline decoration-line underline-offset-4 transition-colors hover:text-navy ${
                searched ? "mt-2" : "mt-5"
              }`}
            >
              Enter dates manually
            </button>
          )}
        </div>
      </div>

      {searched && (
        <main className="mx-auto mt-8 max-w-6xl px-4 sm:px-6" aria-live="polite">
          {state.phase === "loading" && <LoadingState number={state.display} />}
          {state.phase === "error" && (
            <ErrorState error={state.error} onRetry={() => void search(state.query)} onManual={() => openManual(state.query)} />
          )}
          {state.phase === "manual" && (
            <ManualMode
              prefill={state.query}
              onBack={() => {
                setState({ phase: "idle" });
                setSearchKey((k) => k + 1);
                window.history.replaceState(null, "", window.location.pathname);
              }}
            />
          )}
          {state.phase === "success" && (
            <div key={state.data.retrievedAt + state.data.normalizedNumber} className="space-y-5 pit-fade-up">
              {state.data.dataSource === "mock" && <MockBanner />}
              <PatentOverview result={state.data} />
              <DataQualityNotice result={state.data} />
              <HorizontalTimeline result={state.data} />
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
