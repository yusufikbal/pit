"use client";

import { FileSearch, Pill } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { historyKey, loadManualCase, recordHistory, type HistoryEntry } from "@/lib/history";
import { suggest } from "@/lib/library/search";
import { routeQuery, TARGETS } from "@/lib/search/router";
import { SiteFooter } from "../DataNotices";
import { DrugMode } from "../DrugMode";
import { HistoryList } from "../HistoryList";
import { Logo } from "../Logo";
import { ManualMode } from "../ManualMode";
import { PatentSearch } from "../PatentSearch";
import { SessionWatcher } from "../SessionWatcher";
import { useLibrary } from "../useLibrary";
import { PatentSearchPage } from "./PatentSearchPage";

type Module = "patent" | "drug";
type View =
  | { view: "home" }
  | { view: "patent"; query: string; nonce: number }
  | { view: "drug"; query: string; record: string | null; nonce: number }
  | { view: "manual"; caseKey: string | null; nonce: number };

const MODULES: { key: Module; label: string; hint: string; Icon: typeof Pill }[] = [
  { key: "patent", label: "Patent Search", hint: "EP, WO, PCT, US, CA, BR … numbers", Icon: FileSearch },
  { key: "drug", label: "Drug Search", hint: "Drug, active ingredient or brand", Icon: Pill },
];
/** Old addresses (removed modules) → the number they showed. */
const LEGACY = ["global", "latin", "us", "canada", "live", "ep"] as const;

/**
 * A typed question ("semaglutide tr ne zaman bitecek") opens Drug Search for the medicine it names,
 * in the country it names: the drug and the country, nothing else.
 */
function resolve(query: string): { module: Module; query: string; country: string | null } {
  const r = routeQuery(query, []);
  if (r.module === "patent") return { module: "patent", query, country: null };
  if (r.module === "advisor") return { module: "drug", query: r.drug || query, country: r.targets.length === 1 ? r.targets[0] : null };
  return { module: "drug", query, country: null };
}

/**
 * PIT: one search box, two modules. A patent number opens PIT Patent Search; a drug, active
 * ingredient or brand opens PIT Drug Search, which asks for the country first.
 */
export function PitSearchApp() {
  const [view, setView] = useState<View>({ view: "home" });
  const [forced, setForced] = useState<Module | null>(null);
  const [typed, setTyped] = useState("");
  const [searchKey, setSearchKey] = useState(0);
  const lib = useLibrary(true);
  const restoring = useRef(false);

  const setUrl = (params: Record<string, string | null>, mode: "push" | "replace" = "push") => {
    if (restoring.current) return;
    const url = new URL(window.location.href);
    url.search = "";
    for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);
    if (mode === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  };

  const go = useCallback(
    (q: string, opts: { module?: Module | null; record?: string | null } = {}) => {
      const raw = q.trim();
      if (!raw) return;
      const auto = resolve(raw);
      const mod = opts.module ?? forced ?? auto.module;
      const query = mod === auto.module ? auto.query : raw;
      const nonce = Date.now();
      if (mod === "patent") {
        setUrl({ q: query, m: mod !== routeQuery(query, []).module ? "patent" : null });
        setView({ view: "patent", query, nonce });
        recordHistory({ key: historyKey("live", query), source: "live", number: query.toUpperCase(), title: null, statusCode: null, statusLabel: null });
      } else {
        // Opening one medicine of a result list keeps the country already chosen.
        const keep = opts.record ? new URL(window.location.href).searchParams.get("c") : null;
        setUrl({ q: query, m: routeQuery(query, []).module === "patent" ? "drug" : null, rec: opts.record ?? null, c: keep ?? auto.country });
        setView({ view: "drug", query, record: opts.record ?? null, nonce });
        recordHistory({ key: historyKey("drug", opts.record ?? query), source: "drug", number: opts.record ?? query, title: opts.record ? null : "Drug search", statusCode: null, statusLabel: null });
      }
      window.scrollTo({ top: 0 });
    },
    [forced],
  );

  const goHome = () => {
    setView({ view: "home" });
    setForced(null);
    setSearchKey((k) => k + 1);
    setUrl({});
  };

  /** Shows the page the address describes (on start, and on Back / Forward). */
  const applyUrl = () => {
    const p = new URL(window.location.href).searchParams;
    restoring.current = true;
    try {
      if (p.get("manual") === "1" || p.get("mode") === "manual") return setView({ view: "manual", caseKey: p.get("case"), nonce: Date.now() });
      const legacy = LEGACY.map((k) => p.get(k)).find((v) => v && v !== "1");
      const drug = p.get("drug");
      const q = p.get("q") ?? legacy ?? (drug && drug !== "1" ? drug : null);
      if (!q) return setView({ view: "home" });
      const m = p.get("m");
      const forcedHere: Module | null = m === "patent" || m === "drug" ? m : drug ? "drug" : legacy ? "patent" : null;
      const auto = resolve(q.trim());
      const mod = forcedHere ?? auto.module;
      if (mod === "patent") setView({ view: "patent", query: q.trim(), nonce: Date.now() });
      else {
        // An old Advisor address (a question): rewrite it to the drug and country it names.
        if (!forcedHere && auto.query !== q.trim()) {
          const url = new URL(window.location.href);
          url.searchParams.set("q", auto.query);
          if (auto.country && !url.searchParams.get("c")) url.searchParams.set("c", auto.country);
          window.history.replaceState(null, "", url);
        }
        setView({ view: "drug", query: forcedHere ? q.trim() : auto.query, record: p.get("rec"), nonce: Date.now() });
      }
    } finally {
      restoring.current = false;
    }
  };
  const applyRef = useRef(applyUrl);
  applyRef.current = applyUrl;
  useEffect(() => {
    applyRef.current();
  }, []);
  useEffect(() => {
    const onPop = () => {
      // Drug Search keeps its own country choice in the address (?c=): it handles that change itself.
      const p = new URL(window.location.href).searchParams;
      if (view.view === "drug" && p.get("q") === view.query && (p.get("rec") ?? null) === view.record) return;
      applyRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [view]);

  const suggestions = useMemo(() => (lib.library && typed.length >= 2 && !/\d{5,}/.test(typed) ? suggest(lib.library.records, typed) : []), [lib.library, typed]);
  const openEntry = (e: HistoryEntry) => {
    if (e.source === "manual") {
      setView({ view: "manual", caseKey: e.key, nonce: Date.now() });
      setUrl({ manual: "1", case: e.key });
    } else go(e.number, { module: e.source === "drug" ? "drug" : "patent" });
  };
  const autoModule = typed ? resolve(typed).module : null;

  const searchBox = (compact: boolean) => (
    <PatentSearch
      key={`${searchKey}-${compact ? "c" : "h"}`}
      initialValue={view.view === "patent" || view.view === "drug" ? view.query : ""}
      onSearch={(q) => go(q)}
      compact={compact}
      placeholder="Patent number, or a drug, active ingredient or brand"
      label="Search PIT"
      suggestions={suggestions}
      onType={setTyped}
    />
  );

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <SessionWatcher />
      {view.view === "home" ? (
        <main className="flex flex-1 flex-col items-center px-5 pt-[12vh] pb-16">
          <Logo height={84} showTagline />
          <div className="mt-10 w-full max-w-[760px]">{searchBox(false)}</div>
          <div className="mt-8 grid w-full max-w-[760px] gap-3 sm:grid-cols-2" role="group" aria-label="Module">
            {MODULES.map(({ key, label, hint, Icon }) => {
              const on = forced === key || (!forced && autoModule === key);
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={forced === key}
                  onClick={() => setForced(forced === key ? null : key)}
                  className={`flex flex-col items-start gap-1 rounded-[14px] border-2 px-6 py-5 text-left transition-colors ${
                    on ? "border-orange bg-orange-50" : "border-black/10 bg-white hover:border-orange/60"
                  }`}
                >
                  <span className="flex items-center gap-2 text-[20px] font-semibold text-ink">
                    <Icon className="size-6 text-orange" aria-hidden />
                    PIT {label}
                  </span>
                  <span className="text-[13.5px] text-mute">{forced === key ? "Selected" : hint}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[12.5px] text-mute">The module is chosen automatically from what you type; click one to fix it.</p>
          <div className="mt-12 w-full max-w-[760px]">
            <HistoryList onOpen={openEntry} />
          </div>
        </main>
      ) : (
        <>
          <header className="sticky top-0 z-30 border-b border-black/[0.06] bg-white/95 backdrop-blur">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-5 py-2.5 sm:px-8">
              <button type="button" onClick={goHome} aria-label="PIT home" className="cursor-pointer">
                <Logo height={28} />
              </button>
              <div className="min-w-[260px] flex-1">{searchBox(true)}</div>
              <span className="text-[12px] font-semibold tracking-[0.08em] text-orange-text uppercase">
                {view.view === "patent" ? "Patent Search" : view.view === "drug" ? "Drug Search" : "Manual"}
              </span>
            </div>
          </header>
          <main className="flex-1">
            {view.view === "patent" && <PatentSearchPage key={view.nonce} query={view.query} targets={[...TARGETS]} />}
            {view.view === "drug" && (
              <DrugMode key={view.nonce} query={view.query} record={view.record} onOpenRecord={(title) => go(view.query, { module: "drug", record: title || null })} />
            )}
            {view.view === "manual" && <ManualMode key={view.nonce} prefill="" initialCase={view.caseKey ? loadManualCase(view.caseKey) : null} caseKey={view.caseKey} onBack={goHome} onOpenEntry={openEntry} />}
          </main>
        </>
      )}
      <SiteFooter />
    </div>
  );
}
