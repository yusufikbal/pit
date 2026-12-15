"use client";

import { FileSearch, MessageCircleQuestion, Pill } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { historyKey, loadManualCase, recordHistory, type HistoryEntry } from "@/lib/history";
import { searchLibrary, suggest } from "@/lib/library/search";
import { routeQuery, TARGET_LABEL, TARGETS, type Route, type Target } from "@/lib/search/router";
import { SiteFooter } from "../DataNotices";
import { DrugMode } from "../DrugMode";
import { HistoryList } from "../HistoryList";
import { Logo } from "../Logo";
import { ManualMode } from "../ManualMode";
import { PatentSearch } from "../PatentSearch";
import { SessionWatcher } from "../SessionWatcher";
import { useLibrary } from "../useLibrary";
import { PatentSearchPage } from "./PatentSearchPage";

type Module = "patent" | "drug" | "advisor";
type View =
  | { view: "home" }
  | { view: "patent"; query: string; nonce: number }
  | { view: "drug"; query: string; record: string | null; nonce: number }
  | { view: "advisor"; route: Extract<Route, { module: "advisor" }>; nonce: number }
  | { view: "manual"; caseKey: string | null; nonce: number };

const TARGET_KEY = "pit.targets.v1";
const MODULES: { key: Module; label: string; hint: string; Icon: typeof Pill }[] = [
  { key: "patent", label: "Patent Search", hint: "EP, WO, PCT, US, CA, BR … numbers", Icon: FileSearch },
  { key: "drug", label: "Drug Search", hint: "Drug, active ingredient or brand", Icon: Pill },
  { key: "advisor", label: "Advisor", hint: "Ask a question, e.g. “semaglutide tr ne zaman bitecek”", Icon: MessageCircleQuestion },
];
/** Old addresses (removed modules) → the number they showed. */
const LEGACY = ["global", "latin", "us", "canada", "live", "ep"] as const;

function loadTargets(): Target[] {
  try {
    const fromUrl = new URL(window.location.href).searchParams.get("in");
    const list = (fromUrl ?? JSON.parse(localStorage.getItem(TARGET_KEY) ?? "null")?.join?.(",") ?? "").split(",").filter((t: string): t is Target => (TARGETS as string[]).includes(t));
    if (list.length) return TARGETS.filter((t) => list.includes(t));
  } catch {
    /* default */
  }
  return [...TARGETS];
}

/**
 * PIT: one search box, three modules. A number opens PIT Patent Search, a drug / ingredient /
 * brand opens PIT Drug Search, a question opens PIT Advisor. Target countries apply to all three.
 */
export function PitSearchApp() {
  const [view, setView] = useState<View>({ view: "home" });
  const [targets, setTargets] = useState<Target[]>([...TARGETS]);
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
    (q: string, opts: { module?: Module | null; record?: string | null; push?: boolean } = {}) => {
      const query = q.trim();
      if (!query) return;
      const auto = routeQuery(query, targets);
      const mod = opts.module ?? forced ?? auto.module;
      const nonce = Date.now();
      const inParam = targets.join(",");
      if (mod === "patent") {
        setView({ view: "patent", query, nonce });
        recordHistory({ key: historyKey("live", query), source: "live", number: query.toUpperCase(), title: null, statusCode: null, statusLabel: null });
      } else if (mod === "advisor") {
        const r = auto.module === "advisor" ? auto : { module: "advisor" as const, question: query, drug: query, targets, intents: ["expiry" as const] };
        setView({ view: "advisor", route: r, nonce });
        setUrl({ q: query, m: forced === "advisor" ? "advisor" : null, in: r.targets.join(",") }, opts.push === false ? "replace" : "push");
        window.scrollTo({ top: 0 });
        return;
      } else {
        setView({ view: "drug", query, record: opts.record ?? null, nonce });
        recordHistory({ key: historyKey("drug", opts.record ?? query), source: "drug", number: opts.record ?? query, title: opts.record ? null : "Drug search", statusCode: null, statusLabel: null });
      }
      setUrl({ q: query, m: mod !== auto.module ? mod : null, rec: opts.record ?? null, in: inParam }, opts.push === false ? "replace" : "push");
      window.scrollTo({ top: 0 });
    },
    [targets, forced],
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
      setTargets(loadTargets());
      if (p.get("manual") === "1" || p.get("mode") === "manual") return setView({ view: "manual", caseKey: p.get("case"), nonce: Date.now() });
      const legacy = LEGACY.map((k) => p.get(k)).find((v) => v && v !== "1");
      const drug = p.get("drug");
      const q = p.get("q") ?? legacy ?? (drug && drug !== "1" ? drug : null);
      if (!q) return setView({ view: "home" });
      const m = (p.get("m") as Module | null) ?? (drug ? "drug" : legacy ? "patent" : null);
      const query = q.trim();
      const auto = routeQuery(query, loadTargets());
      const mod = m ?? auto.module;
      if (mod === "patent") setView({ view: "patent", query, nonce: Date.now() });
      else if (mod === "advisor")
        setView({
          view: "advisor",
          route: { ...(auto.module === "advisor" ? auto : { module: "advisor", question: query, drug: query, intents: ["expiry"] }), targets: p.get("in") ? loadTargets() : auto.module === "advisor" ? auto.targets : loadTargets() },
          nonce: Date.now(),
        });
      else setView({ view: "drug", query, record: p.get("rec"), nonce: Date.now() });
    } finally {
      restoring.current = false;
    }
  };
  const applyRef = useRef(applyUrl);
  applyRef.current = applyUrl;
  useEffect(() => {
    applyRef.current();
    const onPop = () => applyRef.current();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // An Advisor question names its own countries ("… tr …"); the buttons then show and change those.
  const shown = view.view === "advisor" ? view.route.targets : targets;
  const toggleTarget = (t: Target | "ALL") => {
    // All → one country; clicking a selected country removes it; removing the last one returns to All.
    const picked = t === "ALL" ? [...TARGETS] : shown.length === TARGETS.length ? [t] : shown.includes(t) ? shown.filter((x) => x !== t) : TARGETS.filter((x) => x === t || shown.includes(x));
    const next = picked.length ? picked : [...TARGETS];
    if (view.view === "advisor") {
      setView({ ...view, route: { ...view.route, targets: next } });
      setUrl({ q: view.route.question, m: null, in: next.join(",") }, "replace");
      return;
    }
    setTargets(next);
    try {
      localStorage.setItem(TARGET_KEY, JSON.stringify(next));
      if (view.view !== "home") {
        const url = new URL(window.location.href);
        url.searchParams.set("in", next.join(","));
        window.history.replaceState(null, "", url);
      }
    } catch {
      /* not kept */
    }
    if (view.view === "patent") setView({ ...view, nonce: Date.now() });
  };

  const suggestions = useMemo(() => (lib.library && typed.length >= 2 && !/\d{5,}/.test(typed) ? suggest(lib.library.records, typed) : []), [lib.library, typed]);
  const openEntry = (e: HistoryEntry) => {
    if (e.source === "manual") {
      setView({ view: "manual", caseKey: e.key, nonce: Date.now() });
      setUrl({ manual: "1", case: e.key });
    } else go(e.number, { module: e.source === "drug" ? "drug" : "patent" });
  };
  const activeModule: Module | null = view.view === "home" || view.view === "manual" ? null : view.view;
  const autoModule = typed ? routeQuery(typed, targets).module : null;

  const TargetButtons = ({ big }: { big: boolean }) => (
    <div className={`flex flex-wrap ${big ? "justify-center gap-2.5" : "gap-1.5"}`} role="group" aria-label="Target countries">
      {[...TARGETS, "ALL" as const].map((t) => {
        const on = t === "ALL" ? shown.length === TARGETS.length : shown.includes(t) && shown.length !== TARGETS.length;
        return (
          <button
            key={t}
            type="button"
            aria-pressed={on}
            onClick={() => toggleTarget(t)}
            className={`rounded-[10px] border font-semibold transition-colors ${big ? "px-5 py-3 text-[16px]" : "px-3 py-1.5 text-[13px]"} ${
              on ? "border-orange bg-orange text-white" : "border-black/15 bg-white text-ink hover:border-orange"
            }`}
          >
            {t === "ALL" ? "All" : TARGET_LABEL[t]}
          </button>
        );
      })}
    </div>
  );

  const searchBox = (compact: boolean) => (
    <PatentSearch
      key={`${searchKey}-${compact ? "c" : "h"}`}
      initialValue={view.view === "patent" || view.view === "drug" ? view.query : view.view === "advisor" ? view.route.question : ""}
      onSearch={(q) => go(q)}
      compact={compact}
      placeholder="Patent number, drug, active ingredient — or ask a question"
      label="Search PIT"
      suggestions={suggestions}
      onType={setTyped}
    />
  );

  // Advisor: the medicine the question is about.
  const advisorHits = useMemo(() => (view.view === "advisor" && lib.library ? searchLibrary(lib.library.records, view.route.drug) : []), [view, lib.library]);

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <SessionWatcher />
      {view.view === "home" ? (
        <main className="flex flex-1 flex-col items-center px-5 pt-[12vh] pb-16">
          <Logo height={84} showTagline />
          <div className="mt-10 w-full max-w-[760px]">{searchBox(false)}</div>
          <div className="mt-8 grid w-full max-w-[760px] gap-3 sm:grid-cols-3" role="group" aria-label="Module">
            {MODULES.map(({ key, label, hint, Icon }) => {
              const on = forced === key || (!forced && autoModule === key);
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={forced === key}
                  onClick={() => setForced(forced === key ? null : key)}
                  className={`flex flex-col items-start gap-1 rounded-[14px] border-2 px-5 py-4 text-left transition-colors ${
                    on ? "border-orange bg-orange-50" : "border-black/10 bg-white hover:border-orange/60"
                  }`}
                >
                  <span className="flex items-center gap-2 text-[18px] font-semibold text-ink">
                    <Icon className="size-5 text-orange" aria-hidden />
                    PIT {label}
                  </span>
                  <span className="text-[13px] text-mute">{forced === key ? "Selected" : hint}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[12.5px] text-mute">The module is chosen automatically from what you type; click one to fix it.</p>
          <div className="mt-8">
            <TargetButtons big />
          </div>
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
                {activeModule === "patent" ? "Patent Search" : activeModule === "drug" ? "Drug Search" : activeModule === "advisor" ? "Advisor" : "Manual"}
              </span>
            </div>
            {view.view !== "manual" && (
              <div className="mx-auto max-w-6xl px-5 pb-2.5 sm:px-8">
                <TargetButtons big={false} />
              </div>
            )}
          </header>
          <main className="flex-1">
            {view.view === "patent" && <PatentSearchPage key={view.nonce} query={view.query} targets={targets} />}
            {view.view === "drug" && (
              <DrugMode
                key={view.nonce}
                query={view.query}
                record={view.record}
                region="ALL"
                targets={targets}
                onOpenRecord={(title) => go(view.query, { module: "drug", record: title || null })}
              />
            )}
            {view.view === "advisor" &&
              (advisorHits.length ? (
                <DrugMode
                  key={`${view.nonce}-${advisorHits[0].record.title}`}
                  query={view.route.drug}
                  record={advisorHits[0].record.title}
                  region="ALL"
                  targets={view.route.targets}
                  question={{ text: view.route.question, intents: view.route.intents, targets: view.route.targets }}
                  onOpenRecord={(title) => go(view.route.drug, { module: "drug", record: title || null })}
                />
              ) : (
                <div className="mx-auto max-w-3xl px-5 py-12 sm:px-8">
                  <p className="text-[12px] font-semibold tracking-[0.1em] text-orange-text uppercase">PIT Advisor</p>
                  <h1 className="mt-1 text-[22px] font-semibold text-ink">{view.route.question}</h1>
                  <p className="mt-3 text-[15px] text-ink">
                    {lib.loading
                      ? "Reading the drug library…"
                      : !lib.library
                        ? "The drug library could not be read, so the question cannot be answered now."
                        : view.route.drug
                        ? `No medicine matching “${view.route.drug}” in the drug library. Try the active ingredient or brand name.`
                        : "Name the medicine in the question, e.g. “semaglutide tr ne zaman bitecek”."}
                  </p>
                </div>
              ))}
            {view.view === "manual" && <ManualMode key={view.nonce} prefill="" initialCase={view.caseKey ? loadManualCase(view.caseKey) : null} caseKey={view.caseKey} onBack={goHome} onOpenEntry={openEntry} />}
          </main>
        </>
      )}
      <SiteFooter />
    </div>
  );
}
