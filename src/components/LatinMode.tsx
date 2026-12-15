"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatDate, formatDateTime } from "@/lib/dates";
import type { LatinApplication, LatinResult, LatinTone, RegionId } from "@/lib/latin/buildLatin";
import { InvalidPatentNumberError, normalizeAnyNumber } from "@/lib/patentNumber";
import type { ApiErrorBody } from "@/lib/types";
import { ErrorState } from "./ErrorState";
import { LoadingState } from "./LoadingState";
import { OPS_ACTIVITY_EVENT } from "./UsageMeter";
import type { HcRegisters } from "@/lib/canada/register";
import { SourceLine } from "./DataNotices";
import { useShared } from "./useShared";

type State =
  | { phase: "idle" }
  | { phase: "loading"; display: string }
  | { phase: "ready"; data: LatinResult }
  | { phase: "error"; query: string; error: ApiErrorBody };

const TONE: Record<LatinTone, { dot: string; text: string; bg: string }> = {
  positive: { dot: "#2E7D4F", text: "#256B42", bg: "#F3FAF5" },
  negative: { dot: "#B83A3A", text: "#A12F2F", bg: "#FDF4F4" },
  pending: { dot: "#F07F22", text: "#B8540B", bg: "#FFF6EE" },
  neutral: { dot: "#8A8580", text: "#5E5A55", bg: "#F4F4F4" },
};

/** Region-specific wording (PIT Latin, PIT Canada). */
export const REGION_COPY: Record<RegionId, { mode: string; title: string; adjective: string }> = {
  latin: {
    mode: "PIT Latin",
    title: "Latin America",
    adjective: "Latin American",
  },
  us: {
    mode: "PIT US",
    title: "United States",
    adjective: "US",
  },
  canada: {
    mode: "PIT Canada",
    title: "Canada",
    adjective: "Canadian",
  },
};

/** PIT Latin / PIT Canada: EP number → family members in the region with their legal status. */
export function LatinMode({
  region = "latin",
  initialQuery,
  initialData,
  onQuery,
}: {
  region?: RegionId;
  initialQuery: string;
  /** Already retrieved (e.g. by PIT Global): shown without a new request. */
  initialData?: LatinResult | null;
  onQuery: (display: string) => void;
}) {
  const copy = REGION_COPY[region];
  const [state, setState] = useState<State>(() => (initialData ? { phase: "ready", data: initialData } : { phase: "idle" }));
  const ctrl = useRef<AbortController | null>(null);

  const search = useCallback(
    async (input: string) => {
      let display = input;
      try {
        display = normalizeAnyNumber(input).display;
      } catch (e) {
        if (e instanceof InvalidPatentNumberError) {
          setState({ phase: "error", query: input, error: { code: "INVALID_PATENT_NUMBER", message: e.message } });
          return;
        }
      }
      ctrl.current?.abort();
      const c = new AbortController();
      ctrl.current = c;
      setState({ phase: "loading", display });
      onQuery(display);
      try {
        const res = await fetch(`/api/latin?number=${encodeURIComponent(input)}&region=${region}`, { signal: c.signal });
        window.dispatchEvent(new Event(OPS_ACTIVITY_EVENT));
        const body = (await res.json()) as { ok: true; data: LatinResult } | { ok: false; error: ApiErrorBody };
        if (body.ok) setState({ phase: "ready", data: body.data });
        else setState({ phase: "error", query: input, error: body.error });
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        setState({ phase: "error", query: input, error: { code: "EPO_API_UNAVAILABLE", message: "The PIT server could not be reached." } });
      }
    },
    [onQuery, region],
  );

  useEffect(() => {
    if (initialQuery && !initialData) void search(initialQuery);
    return () => ctrl.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on mount
  }, []);

  return (
    <div>
      <section className="relative isolate overflow-hidden bg-ink text-white">
        <div className="pit-drift pointer-events-none absolute -top-40 -right-40 -z-10 size-[520px] rounded-full bg-orange/20 blur-[120px]" aria-hidden />
        <div className="mx-auto max-w-6xl px-5 pt-12 pb-12 sm:px-8">
          <div className="pit-rise max-w-2xl">
            <p className="flex items-center gap-3 text-[13px] font-medium tracking-[0.08em] text-orange uppercase">
              <span className="h-px w-8 bg-orange" aria-hidden />
              {copy.mode}
            </p>
            <h1 className="mt-5 text-[40px] leading-[1.05] font-medium tracking-[-0.02em]">{copy.title}</h1>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        {state.phase === "loading" && <LoadingState number={state.display} />}
        {state.phase === "error" && (
          <div className="py-20">
            <ErrorState error={state.error} onRetry={() => void search(state.query)} />
          </div>
        )}
        {state.phase === "idle" && (
          <p className="py-16 text-center text-[14px] text-mute">
            Enter an EP number in the search field above.
          </p>
        )}
      </div>
      {state.phase === "ready" && <LatinResultView data={state.data} />}
    </div>
  );
}

function LatinResultView({ data }: { data: LatinResult }) {
  const copy = REGION_COPY[data.region ?? "latin"];
  const [showRelated, setShowRelated] = useState(false);
  const none = data.direct.length + data.related.length === 0;
  return (
    <div className="pit-rise">
      <div className="mx-auto max-w-6xl px-5 pt-12 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-b border-line pb-6">
          <div>
            <p className="text-[13px] text-mute">Patent family of</p>
            <p className="mt-1 text-[34px] leading-tight font-medium tracking-[-0.015em] text-ink tabular">
              {data.epNumber.replace(/^EP(\d{7})([AB]\d)?$/, (_m, n, k) => `EP ${n}${k ? ` ${k}` : ""}`)}
            </p>
          </div>
          <p className="text-[14px] text-mute">
            {data.familySize} documents in the family · {copy.title}:{" "}
            <span className="font-medium text-ink">{data.countries.length ? data.countries.join(", ") : "none"}</span>
          </p>
        </div>
      </div>

      {none ? (
        <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
          <div className="rounded-[10px] bg-sand px-6 py-5">
            <p className="text-[15px] font-medium text-ink">No {copy.adjective} member in this patent family</p>
            <p className="mt-1 text-[14px] text-mute">Counterparts filed without a shared priority are not in the family data.</p>
          </div>
        </div>
      ) : (
        <>
          <section className="mx-auto max-w-6xl px-5 pt-10 sm:px-8" aria-labelledby="latin-direct">
            <h2 id="latin-direct" className="text-[22px] font-medium text-ink">
              Direct counterparts <span className="text-mute">({data.direct.length})</span>
            </h2>
            <div className="mt-5 space-y-4">
              {data.direct.length ? (
                data.direct.map((a) => <ApplicationCard key={a.applicationNumber} a={a} />)
              ) : (
                <p className="rounded-[10px] bg-sand px-6 py-4 text-[14px] text-mute">No direct counterpart found in the family data.</p>
              )}
            </div>
          </section>

          {data.related.length > 0 && (
            <section className="mx-auto max-w-6xl px-5 pt-10 sm:px-8" aria-labelledby="latin-related">
              <button
                type="button"
                onClick={() => setShowRelated((x) => !x)}
                aria-expanded={showRelated}
                className="group flex w-full items-center justify-between gap-4 rounded-[10px] border border-line px-5 py-4 text-left transition-colors hover:border-ink/30"
              >
                <span>
                  <span id="latin-related" className="block text-[18px] font-medium text-ink">
                    Related applications <span className="text-mute">({data.related.length})</span>
                  </span>
                  <span className="mt-0.5 block text-[13.5px] text-mute">Different priority: may cover other subject-matter.</span>
                </span>
                <span aria-hidden className={`text-[14px] text-ink transition-transform duration-300 ${showRelated ? "rotate-180" : ""}`}>
                  ▼
                </span>
              </button>
              {showRelated && (
                <div className="mt-4 space-y-4">
                  {data.related.map((a) => (
                    <ApplicationCard key={a.applicationNumber} a={a} />
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      <div className="mx-auto max-w-6xl px-5 pt-10 pb-4 sm:px-8">
        <SourceLine>EPO INPADOC family and legal events · {formatDateTime(data.retrievedAt)}</SourceLine>
      </div>
    </div>
  );
}

function ApplicationCard({ a }: { a: LatinApplication }) {
  const [open, setOpen] = useState(false);
  const hc = useShared<HcRegisters>(a.country === "CA" ? "/api/canada-register" : null);
  const digits = a.applicationNumber.replace(/\D/g, "");
  const csp = hc.data?.csp.rows.filter((c) => c.patent === digits);
  const t = TONE[a.status.tone];
  return (
    <article className="overflow-hidden rounded-[10px] border border-line bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <div className="grid gap-x-8 gap-y-4 px-5 py-5 sm:px-6 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.3fr)_minmax(0,0.9fr)]">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[13px] text-mute">
            <span className="rounded-[4px] bg-ink px-1.5 py-0.5 text-[11.5px] font-semibold tracking-[0.06em] text-white">{a.country}</span>
            {a.countryName}
          </p>
          <p className="mt-2 text-[20px] font-medium tracking-[-0.01em] text-ink tabular">{a.applicationNumber}</p>
          <p className="mt-0.5 text-[13.5px] text-mute">
            Filed {formatDate(a.filingDate)}
            {a.publications.length > 0 && ` · ${a.publications.map((p) => p.number).join(", ")}`}
          </p>
        </div>

        <div className="min-w-0">
          <p
            className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-[14.5px] font-medium"
            style={{ background: t.bg, color: t.text }}
          >
            <span className="size-2 rounded-full" style={{ background: t.dot }} aria-hidden />
            {a.status.label}
            {a.status.date && <span className="font-normal opacity-80">· {formatDate(a.status.date)}</span>}
          </p>
          {a.flags.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-2">
              {a.flags.map((f) => (
                <li
                  key={f.kind}
                  className="rounded-full border border-[#B83A3A]/40 px-2.5 py-0.5 text-[12.5px] font-medium text-[#A12F2F]"
                >
                  {f.label}
                  {f.date && ` · ${formatDate(f.date)}`}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[12.5px] text-mute">
            {a.status.verified ? "Based on " : ""}
            {a.status.basis}
          </p>
        </div>

        <div className="min-w-0 text-[13.5px] md:text-right">
          {a.termEnd && (
            <p className="text-ink">
              Term ends <span className="font-medium tabular">{formatDate(a.termEnd)}</span>
              <span className="block text-[12px] text-mute">{a.termBasis ?? "filing + 20 years"}</span>
            </p>
          )}
          {a.termEnd &&
            a.orangeBook?.some((o) => o.expires && o.expires !== a.termEnd) && (
              <p className="mt-1 text-[12px] font-medium text-[#8a5a00]">
                Conflicting dates: the Orange Book lists {[...new Set(a.orangeBook.filter((o) => o.expires).map((o) => formatDate(o.expires)))].join(", ")} —
                the official listing takes precedence over this estimate. Review required.
              </p>
            )}
          {a.orangeBook?.map((o) => (
            <p key={o.brand + o.application} className="mt-1 text-ink">
              Orange Book: <span className="font-medium">{o.brand}</span>
              {o.expires && <> · until <span className="font-medium tabular">{formatDate(o.expires)}</span></>}
              <span className="block text-[12px] text-mute">{o.application}</span>
            </p>
          ))}
          {csp?.map((c) => (
            <p key={c.csp} className="mt-1 text-ink">
              CSP {c.status?.toLowerCase() ?? ""}
              {c.ends && <> · until <span className="font-medium tabular">{formatDate(c.ends)}</span></>}
              <span className="block text-[12px] text-mute">Health Canada CSP {c.csp}</span>
            </p>
          ))}
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 md:justify-end">
            {a.country === "US" && a.publications.length > 0 && (
              <a
                href={`https://patents.google.com/patent/${a.publications.at(-1)!.number}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-orange-text underline-offset-4 hover:underline"
              >
                Google Patents ↗
              </a>
            )}
            {a.office && a.country !== "US" && (
              <a href={a.office.url} target="_blank" rel="noopener noreferrer" className="font-medium text-orange-text underline-offset-4 hover:underline">
                Verify at {a.office.name} ↗
              </a>
            )}
            <a href={a.espacenetUrl} target="_blank" rel="noopener noreferrer" className="text-mute underline-offset-4 hover:text-ink hover:underline">
              Espacenet ↗
            </a>
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        disabled={a.events.length === 0}
        className="flex w-full items-center justify-between border-t border-line bg-sand/60 px-5 py-2.5 text-left text-[13px] font-medium text-ink transition-colors enabled:hover:bg-sand disabled:cursor-default disabled:text-mute sm:px-6"
      >
        <span>
          {a.events.length ? `Legal events (${a.events.length})` : "No legal events in the EPO data"}
          {a.lastEvent && !open && (
            <span className="ml-2 font-normal text-mute">
              latest {formatDate(a.lastEvent.date)} · {a.lastEvent.code}
              {a.lastEvent.description ? ` ${a.lastEvent.description.toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}` : ""}
            </span>
          )}
        </span>
        {a.events.length > 0 && <span aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`}>▼</span>}
      </button>
      {open && (
        <ol className="divide-y divide-line border-t border-line px-5 sm:px-6">
          {[...a.events].reverse().map((e, i) => {
            const free = e.text
              .map((l) => /Free Format Text\s+(.*)$/i.exec(l)?.[1]?.trim())
              .filter((x): x is string => !!x);
            return (
              <li key={`${e.code}-${e.date}-${i}`} className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 py-2.5 text-[13.5px] sm:grid-cols-[100px_60px_1fr]">
                <span className="text-mute tabular">{formatDate(e.date)}</span>
                <span className="font-medium text-ink">{e.code}</span>
                <span className="col-span-2 min-w-0 text-ink sm:col-span-1">
                  {e.description ?? "—"}
                  {free.map((f, k) => (
                    <span key={k} className="mt-1 block text-[12.5px] break-words text-mute">
                      {f}
                    </span>
                  ))}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </article>
  );
}
