"use client";

import { ArrowRight, Globe2 } from "lucide-react";
import { useEffect, useState } from "react";
import { formatDate, formatDateTime } from "@/lib/dates";
import type { LatinApplication, LatinResult, LatinTone } from "@/lib/latin/buildLatin";
import { InvalidPatentNumberError, normalizeAnyNumber } from "@/lib/patentNumber";
import type { GlobalRegion, GlobalResult } from "@/lib/services/globalService";
import type { ApiErrorBody, LegalStatusCode, PatentResult } from "@/lib/types";
import { inPage, pageUrl } from "./links";
import { OPS_ACTIVITY_EVENT } from "./UsageMeter";

export const GLOBAL_REGION_LABEL: Record<GlobalRegion, { mode: string; name: string }> = {
  europe: { mode: "PIT Europe", name: "Europe" },
  us: { mode: "PIT US", name: "United States" },
  canada: { mode: "PIT Canada", name: "Canada" },
  latin: { mode: "PIT Latin", name: "Latin America" },
};

const TONE: Record<LatinTone, string> = {
  positive: "#4ADE80",
  negative: "#F87171",
  pending: "#F9B27A",
  neutral: "#A8A29E",
};

function epTone(code: LegalStatusCode): LatinTone {
  if (["MAINTAINED_AS_GRANTED", "MAINTAINED_AS_AMENDED", "NO_OPPOSITION_FILED", "OPPOSITION_REJECTED", "OPPOSITION_PERIOD_OPEN"].includes(code))
    return "positive";
  if (["FINALLY_REVOKED", "APPLICATION_REFUSED", "APPLICATION_WITHDRAWN"].includes(code)) return "negative";
  if (code === "UNKNOWN") return "neutral";
  return "pending";
}

const STATUS_RANK: Record<string, number> = { granted: 0, "grant-intended": 1, "refusal-appealed": 2, undetermined: 3, published: 4 };

/** The most advanced direct counterpart per country, for the at-a-glance row. */
function bestPerCountry(apps: LatinApplication[]) {
  const best = new Map<string, LatinApplication>();
  for (const a of apps) {
    const cur = best.get(a.country);
    if (!cur || (STATUS_RANK[a.status.code] ?? 9) < (STATUS_RANK[cur.status.code] ?? 9)) best.set(a.country, a);
  }
  return [...best.values()];
}

const spaced = (n: string) => n.replace(/^EP(\d{7})([AB]\d)?$/, (_m, d, k) => `EP ${d}${k ? ` ${k}` : ""}`);

type State = { phase: "loading" } | { phase: "ready"; data: GlobalResult } | { phase: "error"; error: ApiErrorBody };

/** PIT Global: one EP number, the selected regions summarised side by side, each linking to its own page. */
export function GlobalMode({
  query,
  regions,
  initialData,
  onLoaded,
  onOpen,
}: {
  query: string;
  regions: GlobalRegion[];
  initialData?: GlobalResult | null;
  onLoaded: (data: GlobalResult) => void;
  onOpen: (region: GlobalRegion, data: GlobalResult) => void;
}) {
  const [state, setState] = useState<State>(() => (initialData ? { phase: "ready", data: initialData } : { phase: "loading" }));

  useEffect(() => {
    if (initialData) return;
    const ctrl = new AbortController();
    let display = query;
    try {
      display = normalizeAnyNumber(query).display;
    } catch (e) {
      if (e instanceof InvalidPatentNumberError) {
        setState({ phase: "error", error: { code: "INVALID_PATENT_NUMBER", message: e.message } });
        return;
      }
    }
    fetch(`/api/global?number=${encodeURIComponent(display)}&regions=${regions.join(",")}`, { signal: ctrl.signal })
      .then(async (res) => {
        window.dispatchEvent(new Event(OPS_ACTIVITY_EVENT));
        const body = (await res.json()) as { ok: true; data: GlobalResult } | { ok: false; error: ApiErrorBody };
        if (body.ok) {
          setState({ phase: "ready", data: body.data });
          onLoaded(body.data);
        } else setState({ phase: "error", error: body.error });
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setState({ phase: "error", error: { code: "EPO_API_UNAVAILABLE", message: "The PIT server could not be reached." } });
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one request per mount (the parent remounts for a new search)
  }, []);

  const shown = state.phase === "ready" ? state.data.regions : regions;
  let display = query;
  try {
    display = normalizeAnyNumber(query).display;
  } catch {
    /* keep as typed */
  }

  return (
    <section className="relative isolate min-h-[calc(100svh-64px)] overflow-hidden bg-[#0E1015] text-white">
      {/* Atmosphere: warm glows and a faint meridian grid */}
      <div className="pointer-events-none absolute -top-48 left-1/2 -z-10 size-[760px] -translate-x-1/2 rounded-full bg-[#F07F22]/20 blur-[140px]" aria-hidden />
      <div className="pointer-events-none absolute -right-40 bottom-0 -z-10 size-[520px] rounded-full bg-[#FFD9AE]/10 blur-[120px]" aria-hidden />
      <div
        className="pointer-events-none absolute inset-0 -z-10 opacity-[0.07]"
        style={{
          backgroundImage:
            "radial-gradient(circle at 50% -20%, transparent 0 38%, #fff 38.2% 38.4%, transparent 38.6% 52%, #fff 52.2% 52.4%, transparent 52.6% 66%, #fff 66.2% 66.4%, transparent 66.6%), linear-gradient(90deg, transparent 49.9%, #fff 50%, transparent 50.1%)",
        }}
        aria-hidden
      />

      <div className="mx-auto max-w-6xl px-5 pt-14 pb-20 sm:px-8 sm:pt-20">
        <div className="pit-rise text-center">
          <p className="inline-flex items-center gap-2 rounded-full border border-[#F9B27A]/30 bg-white/[0.04] px-3.5 py-1 text-[12px] font-semibold tracking-[0.18em] text-[#F9C98F] uppercase">
            <Globe2 className="size-3.5" aria-hidden />
            Global Patent Search
          </p>
          <h1 className="pit-sheen mt-6 text-[44px] leading-none font-medium tracking-[-0.025em] tabular sm:text-[64px]">{spaced(display)}</h1>
          <p className="mt-4 text-[15px] text-white/55">
            {shown.map((r) => GLOBAL_REGION_LABEL[r].name).join("  ·  ")}
          </p>
          {state.phase === "ready" && state.data.ep && state.data.ep !== state.data.number && (
            <p className="mt-2 text-[13px] text-white/45">Europe: {spaced(state.data.ep)} (same family)</p>
          )}
        </div>

        {state.phase === "error" && (
          <div className="mx-auto mt-14 max-w-lg rounded-[14px] border border-white/10 bg-white/[0.04] px-6 py-5 text-center">
            <p className="text-[16px] font-medium">The summary could not be prepared</p>
            <p className="mt-1 text-[14px] text-white/60">{state.error.message}</p>
          </div>
        )}

        {state.phase === "loading" && (
          <>
            <p className="mt-10 text-center text-[13.5px] text-white/50" role="status">
              Collecting the Register record and the worldwide family from the EPO…
            </p>
            <div className={`mt-8 grid gap-5 ${gridCols(regions.length)}`}>
              {regions.map((r) => (
                <div key={r} className="h-[300px] overflow-hidden rounded-[18px] border border-white/10 bg-white/[0.03]">
                  <div className="pit-global-shimmer h-full w-full" />
                </div>
              ))}
            </div>
          </>
        )}

        {state.phase === "ready" && <GlobalReady data={state.data} onOpen={(r) => onOpen(r, state.data)} />}
      </div>
    </section>
  );
}

function gridCols(n: number) {
  return n >= 4 ? "md:grid-cols-2 xl:grid-cols-4" : n === 3 ? "md:grid-cols-3" : n === 2 ? "md:grid-cols-2" : "mx-auto max-w-xl";
}

function GlobalReady({ data, onOpen }: { data: GlobalResult; onOpen: (r: GlobalRegion) => void }) {
  const chips: { key: string; code: string; label: string; tone: LatinTone }[] = [];
  if (data.europe?.ok) {
    const s = data.europe.data.status;
    chips.push({
      key: "EP",
      code: "EP",
      label: s.breakdown ? `${s.breakdown.oppositionOutcome} · under appeal` : s.label,
      tone: epTone(s.code),
    });
  }
  for (const r of ["us", "canada", "latin"] as const) {
    const part = data[r];
    if (!part?.ok) continue;
    for (const a of bestPerCountry(part.data.direct)) chips.push({ key: a.country, code: a.country, label: a.status.label, tone: a.status.tone });
  }

  return (
    <div className="pit-rise">
      {chips.length > 0 && (
        <div className="mt-10">
          <p className="text-center text-[11.5px] font-semibold tracking-[0.2em] text-white/40 uppercase">At a glance</p>
          <ul className="mt-4 flex flex-wrap justify-center gap-2.5">
            {chips.map((c) => (
              <li
                key={c.key}
                className="inline-flex items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.05] py-1.5 pr-4 pl-1.5 text-[13.5px] backdrop-blur-sm"
              >
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11.5px] font-semibold tracking-[0.06em]">{c.code}</span>
                <span className="size-2 rounded-full" style={{ background: TONE[c.tone], boxShadow: `0 0 10px ${TONE[c.tone]}` }} aria-hidden />
                <span className="text-white/85">{c.label}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-center text-[12px] text-white/35">Direct counterparts only · status derived by PIT</p>
        </div>
      )}

      <div className={`mt-10 grid gap-5 ${gridCols(data.regions.length)}`}>
        {data.regions.map((r, i) => (
          <article
            key={r}
            className="pit-rise group relative flex flex-col overflow-hidden rounded-[18px] border border-white/10 bg-[linear-gradient(160deg,rgba(255,255,255,0.07),rgba(255,255,255,0.02))] p-6 shadow-[0_20px_60px_-30px_rgba(0,0,0,0.8)] transition-[border-color,transform] duration-300 hover:-translate-y-0.5 hover:border-[#F9B27A]/40"
            style={{ animationDelay: `${80 + i * 90}ms` }}
          >
            <span className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,#F9B27A,transparent)] opacity-60" aria-hidden />
            <p className="text-[11.5px] font-semibold tracking-[0.18em] text-[#F9C98F] uppercase">{GLOBAL_REGION_LABEL[r].mode}</p>
            <h2 className="mt-1 text-[22px] font-medium">{GLOBAL_REGION_LABEL[r].name}</h2>
            <div className="mt-5 flex-1">
              {r === "europe" ? <EuropeSummary part={data.europe} /> : <RegionSummary part={data[r]} />}
            </div>
            {data[r]?.ok ? (
              <a
                href={r === "europe" ? pageUrl.europe(data.ep ?? data.number) : pageUrl[r](data.number)}
                onClick={inPage(() => onOpen(r))}
                className="mt-6 inline-flex items-center justify-between gap-3 rounded-[10px] border border-white/10 bg-white/[0.06] px-4 py-3 text-[14px] font-medium transition-colors hover:border-[#F9B27A]/50 hover:bg-[#F07F22]/15"
              >
                Open {GLOBAL_REGION_LABEL[r].mode}
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </a>
            ) : (
              <span className="mt-6 inline-flex items-center justify-between gap-3 rounded-[10px] border border-white/10 bg-white/[0.06] px-4 py-3 text-[14px] font-medium opacity-40">
                Open {GLOBAL_REGION_LABEL[r].mode}
                <ArrowRight className="size-4" aria-hidden />
              </span>
            )}
          </article>
        ))}
      </div>

      <p className="mx-auto mt-12 max-w-3xl text-center text-[12px] text-white/40">
        Source: EPO · {formatDateTime(data.retrievedAt)} ·{" "}
        <a href="/sources" target="_blank" rel="noopener" className="underline underline-offset-4 hover:text-white/80">
          How PIT reads the data
        </a>
      </p>
    </div>
  );
}

function PartError({ error }: { error: ApiErrorBody }) {
  return <p className="text-[14px] text-white/60">{error.message}</p>;
}

function EuropeSummary({ part }: { part: GlobalResult["europe"] }) {
  if (!part) return null;
  if (!part.ok) return <PartError error={part.error} />;
  const d: PatentResult = part.data;
  const s = d.status;
  const tone = epTone(s.code);
  const opponents = d.oppositions?.opponents.length ?? 0;
  return (
    <div>
      {s.breakdown ? (
        <dl className="space-y-2">
          <div>
            <dt className="text-[12px] text-white/45">Opposition outcome</dt>
            <dd className="text-[18px] leading-snug font-medium">{s.breakdown.oppositionOutcome}</dd>
          </div>
          <div>
            <dt className="text-[12px] text-white/45">Appeal status</dt>
            <dd className="text-[18px] leading-snug font-medium">{s.breakdown.appealStatus}</dd>
          </div>
        </dl>
      ) : (
        <p className="flex items-start gap-2.5 text-[19px] leading-snug font-medium">
          <span className="mt-2 size-2 shrink-0 rounded-full" style={{ background: TONE[tone], boxShadow: `0 0 10px ${TONE[tone]}` }} aria-hidden />
          {s.label}
        </p>
      )}
      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-white/10 pt-4 text-[13px]">
        <Fact k="Grant" v={d.patent.grantDate ? formatDate(d.patent.grantDate) : "Not granted"} />
        <Fact k="Opponents" v={d.oppositionDataAvailable ? String(opponents) : "n/a"} />
        <Fact k="Appeals" v={d.appealDataAvailable ? String(d.appeals.length) : "n/a"} />
        <Fact k="Publication" v={d.patent.publicationNumber} />
      </dl>
    </div>
  );
}

function RegionSummary({ part }: { part: GlobalResult["canada"] }) {
  if (!part) return null;
  if (!part.ok) return <PartError error={part.error} />;
  const d: LatinResult = part.data;
  const total = d.direct.length + d.related.length;
  if (total === 0) {
    return (
      <div>
        <p className="text-[19px] leading-snug font-medium text-white/80">No member in the patent family</p>
        <p className="mt-2 text-[13px] text-white/45">The EPO family data lists no application from this region.</p>
      </div>
    );
  }
  return (
    <div>
      <p className="text-[19px] leading-snug font-medium">
        {d.direct.length} direct counterpart{d.direct.length === 1 ? "" : "s"}
        {d.related.length > 0 && <span className="text-white/45"> · {d.related.length} related</span>}
      </p>
      <ul className="mt-4 space-y-2.5 border-t border-white/10 pt-4">
        {d.direct.slice(0, 5).map((a) => (
          <li key={a.applicationNumber} className="text-[13.5px]">
            <div className="flex items-center justify-between gap-3">
              <span className="truncate">
                <span className="mr-2 rounded-[4px] bg-white/10 px-1.5 py-0.5 text-[11px] font-semibold">{a.country}</span>
                <span className="text-white/75 tabular">{a.applicationNumber.replace(/^[A-Z]{2} /, "")}</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1.5">
                <span className="size-1.5 rounded-full" style={{ background: TONE[a.status.tone] }} aria-hidden />
                {a.status.label}
              </span>
            </div>
            {a.flags.length > 0 && <p className="mt-1 text-right text-[12px] text-[#F87171]">{a.flags.map((f) => f.label).join(" · ")}</p>}
          </li>
        ))}
        {d.direct.length === 0 && <li className="text-[13px] text-white/50">Only related applications (different priority).</li>}
        {d.direct.length > 5 && <li className="text-[12.5px] text-white/45">+{d.direct.length - 5} more</li>}
      </ul>
    </div>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-white/45">{k}</dt>
      <dd className="truncate font-medium text-white/90 tabular">{v}</dd>
    </div>
  );
}
