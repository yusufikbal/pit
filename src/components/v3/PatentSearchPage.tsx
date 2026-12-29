"use client";

import { countedSpcs } from "@/lib/spc/fromLegal";
import { ChevronDown } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { addMonths, formatDate } from "@/lib/dates";
import { uaeCheckText } from "@/lib/gulf/ipdl";
import { historyKey, saveManualCase } from "@/lib/history";
import { resultToManualCase } from "@/lib/manual/fromResult";
import { CENTRAL_AMERICA, EASTERN_EUROPE, LATIN_AMERICA } from "@/lib/epo/familyParser";
import { nationalNotes, type LatinApplication, type LatinResult } from "@/lib/latin/buildLatin";
import type { LibraryRecord } from "@/lib/library/model";
import type { DrugRegionPatents } from "@/lib/library/regions";
import { patentTrLabel } from "@/lib/library/status";
import { TARGET_LABEL, TARGETS, type Target } from "@/lib/search/router";
import type { GlobalRegion, GlobalResult } from "@/lib/services/globalService";
import type { ApiErrorBody } from "@/lib/types";
import { AppealPanel } from "../AppealPanel";
import { ClaimsPanel } from "../ClaimsPanel";
import { DataQualityNotice, ResultFooter } from "../DataNotices";
import { HorizontalTimeline } from "../HorizontalTimeline";
import { OppositionPanel } from "../OppositionPanel";
import { PatentOverview } from "../PatentOverview";
import { ResultDeadlines } from "../ResultDeadlines";
import { OPS_ACTIVITY_EVENT } from "../UsageMeter";
import { useLibrary } from "../useLibrary";
import { PdfButton } from "./PdfButton";

const SHOWN_KEY = "pit.patent.countries.v1";
const REGION_OF: Record<Target, GlobalRegion> = { TR: "turkey", EU: "europe", US: "us", CA: "canada", LA: "latin", SA: "saudi", AE: "saudi", CAM: "latin", EEU: "east" };
const STATUS_RANK: Record<string, number> = { granted: 0, "grant-intended": 1, "refusal-appealed": 2, examination: 2.5, published: 3, undetermined: 4, lapsed: 5, withdrawn: 6, refused: 7, "grant-cancelled": 8 };
const TONE: Record<string, string> = { positive: "text-[#256B42]", negative: "text-[#A12F2F]", pending: "text-orange-text", neutral: "text-mute" };

type State = { phase: "loading" } | { phase: "ready"; data: GlobalResult } | { phase: "error"; error: ApiErrorBody };

interface Row {
  key: string;
  /** Target the row belongs to (for the country filter). */
  target?: Target;
  /** "direct": counterpart of the searched patent; "family": another application of its INPADOC family. */
  kind?: "direct" | "family";
  country: string;
  patent: string;
  status: string;
  tone: string;
  term: string;
  extra: string;
  source: string;
  related: number;
}

const best = (apps: LatinApplication[]) =>
  [...apps].sort((a, b) => (STATUS_RANK[a.status.code] ?? 9) - (STATUS_RANK[b.status.code] ?? 9))[0] ?? null;

function rowsFor(
  part: { ok: true; data: LatinResult } | { ok: false; error: ApiErrorBody } | undefined,
  countries: Record<string, string>,
  source: string,
  target: Target,
): { rows: Row[]; none: string[]; error: string | null } {
  if (!part) return { rows: [], none: [], error: null };
  if (!part.ok) return { rows: [], none: [], error: part.error.message };
  const rows: Row[] = [];
  const none: string[] = [];
  const line = (a: LatinApplication, kind: "direct" | "family", name: string, extraCount = 0): Row => {
    const ob = a.orangeBook?.filter((o) => o.expires);
    return {
      key: `${target}-${a.country}-${kind}-${a.applicationNumber}`,
      target,
      kind,
      country: name,
      patent: `${a.applicationNumber}${extraCount ? ` (+${extraCount})` : ""}`,
      status: `${a.status.label}${a.national && a.status.date ? ` · ${formatDate(a.status.date)}` : ""}`,
      tone: TONE[a.status.tone] ?? "text-ink",
      term: a.termEnd ? formatDate(a.termEnd) : "—",
      extra: ob?.length ? `Orange Book: ${[...new Set(ob.map((o) => formatDate(o.expires)))].join(", ")}` : [a.termBasis, ...nationalNotes(a)].filter(Boolean).join(" · "),
      source: a.national ? `${a.national.source}${a.national.issue ? ` up to issue ${a.national.issue}` : ""} (${formatDate(a.national.asOf)})` : source,
      related: 0,
    };
  };
  for (const [cc, name] of Object.entries(countries)) {
    const direct = part.data.direct.filter((a) => a.country === cc);
    const family = part.data.related.filter((a) => a.country === cc);
    if (!direct.length && !family.length) {
      none.push(name);
      continue;
    }
    // Brazil and the UAE: every application known from the office itself, divisionals included — one row each.
    if (direct.some((a) => a.national))
      for (const a of [...direct].sort((x, y) => (STATUS_RANK[x.status.code] ?? 9) - (STATUS_RANK[y.status.code] ?? 9))) rows.push(line(a, "direct", name));
    else {
      const a = best(direct);
      if (a) rows.push(line(a, "direct", name, direct.length - 1));
    }
    // INPADOC family members (other applications of the family): listed right after, one row each.
    const seen = new Set<string>();
    for (const f of [...family].sort((x, y) => (y.termEnd ?? "").localeCompare(x.termEnd ?? ""))) {
      if (seen.has(f.applicationNumber)) continue;
      seen.add(f.applicationNumber);
      rows.push(line(f, "family", name));
    }
  }
  return { rows, none, error: null };
}

/**
 * PIT Patent Search: any number (EP, WO, PCT, US, CA, BR …) → its family's status in the target
 * countries, the drug library's assessment, and the EP record (timeline, opposition, appeal, claims).
 */
export function PatentSearchPage({ query, targets }: { query: string; targets: Target[] }) {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [epExtra, setEpExtra] = useState<DrugRegionPatents | null>(null);
  const lib = useLibrary(true);
  const regions = useMemo(() => [...new Set(targets.map((t) => REGION_OF[t]))], [targets]);
  // Countries shown in the status table: from the address (?c=TR,EU), else this browser's last choice.
  const [shown, setShown] = useState<Target[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const fromUrl = new URL(window.location.href).searchParams.get("c");
      const saved = fromUrl ? fromUrl.split(",") : (JSON.parse(localStorage.getItem(SHOWN_KEY) ?? "[]") as string[]);
      return TARGETS.filter((t) => saved.includes(t));
    } catch {
      return [];
    }
  });
  const [open, setOpen] = useState(true);
  const toggle = (t: Target) => {
    const next = shown.includes(t) ? shown.filter((x) => x !== t) : TARGETS.filter((x) => x === t || shown.includes(x));
    setShown(next);
    setOpen(true);
    try {
      localStorage.setItem(SHOWN_KEY, JSON.stringify(next));
      const url = new URL(window.location.href);
      if (next.length) url.searchParams.set("c", next.join(","));
      else url.searchParams.delete("c");
      window.history.replaceState(window.history.state, "", url);
    } catch {
      /* not kept */
    }
  };

  useEffect(() => {
    const ctrl = new AbortController();
    setState({ phase: "loading" });
    setEpExtra(null);
    fetch(`/api/global?number=${encodeURIComponent(query)}&regions=${regions.join(",")}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((b: { ok: true; data: GlobalResult } | { ok: false; error: ApiErrorBody }) => {
        setState(b.ok ? { phase: "ready", data: b.data } : { phase: "error", error: b.error });
        window.dispatchEvent(new Event(OPS_ACTIVITY_EVENT));
        const ep = b.ok ? b.data.ep : null;
        if (ep)
          fetch(`/api/drug-regions?eps=${encodeURIComponent(ep)}`, { signal: ctrl.signal })
            .then((r) => r.json())
            .then((x: { ok: boolean; data?: DrugRegionPatents[] }) => setEpExtra(x.data?.[0] ?? null))
            .catch(() => undefined);
      })
      .catch((e: Error) => e.name !== "AbortError" && setState({ phase: "error", error: { code: "EPO_API_UNAVAILABLE", message: "The PIT server could not be reached." } }));
    return () => ctrl.abort();
  }, [query, regions]);

  const data = state.phase === "ready" ? state.data : null;
  const ep = data?.ep ?? null;
  const epKey = ep?.replace(/[A-Z]\d?$/, "").replace(/\s/g, "") ?? null;
  // The drug library's records that name this patent (same EP number).
  const inLibrary = useMemo(() => {
    if (!epKey || !lib.library) return [] as { record: LibraryRecord; note: string; tr: string }[];
    const out: { record: LibraryRecord; note: string; tr: string }[] = [];
    for (const r of lib.library.records)
      for (const p of r.patents)
        if (p.ep && p.ep.replace(/[A-Z]\d?$/, "") === epKey) out.push({ record: r, note: p.subject ?? "—", tr: patentTrLabel(p) + (p.tr ? ` · ${p.tr}` : "") });
    return out;
  }, [epKey, lib.library]);

  if (state.phase === "loading")
    return (
      <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
        <p className="animate-pulse text-[15px] text-mute">Reading the patent family for {query}…</p>
      </div>
    );
  if (state.phase === "error")
    return (
      <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
        <p className="text-[16px] font-medium text-[#A12F2F]">{state.error.message}</p>
        <p className="mt-2 text-[13.5px] text-mute">Check the number. Supported: EP, WO, PCT/…, US, CA, BR (incl. PI …), MX and other national numbers.</p>
      </div>
    );

  const d = state.data;
  const europe = d.europe?.ok ? d.europe.data : null;
  const allRows: Row[] = [];
  const allNotes: [Target, string][] = [];
  if (targets.includes("TR")) {
    const tr = rowsFor(d.turkey, { TR: "Türkiye" }, "EPO family (INPADOC)", "TR");
    const nat = epExtra?.national?.TR;
    // A fee paid in an earlier year does not keep the patent alive past its 20-year term.
    const termOver = !!(nat?.state === "in-force" && europe?.patent.filingDate && addMonths(europe.patent.filingDate, 240) < new Date().toISOString().slice(0, 10));
    if (tr.rows.length) allRows.push(...tr.rows);
    else if (nat && nat.state !== "no-report")
      allRows.push({
        key: "TR",
        country: "Türkiye",
        patent: `${europe?.patent.publicationNumber ?? ep ?? d.number} (TR)`,
        status: termOver ? "Expired (term ended)" : nat.state === "in-force" ? "In force" : nat.neverValidated ? "Not validated" : "Lapsed",
        tone: termOver ? "text-mute" : nat.state === "in-force" ? "text-[#256B42]" : "text-[#A12F2F]",
        term: nat.state === "in-force" && europe?.patent.filingDate ? formatDate(addMonths(europe.patent.filingDate, 240)) : nat.date ? `Lapsed ${formatDate(nat.date)}` : "—",
        extra: nat.basis,
        source: "Reported by TÜRKPATENT to the EPO (INPADOC)",
        related: 0,
      });
    else if (inLibrary.length)
      allRows.push({ key: "TR", country: "Türkiye", patent: inLibrary[0].tr, status: "Library", tone: "text-ink", term: "—", extra: "From the drug library (no Turkish record in the EPO data)", source: "Drug library", related: 0 });
    else
      allRows.push({
        key: "TR",
        country: "Türkiye",
        patent: "No Turkish record",
        status: europe?.patent.grantDate ? "No Turkish report" : "EP not granted",
        tone: "text-mute",
        term: "—",
        extra: europe?.patent.grantDate
          ? epExtra
            ? "TÜRKPATENT reported no annual fee or lapse for this patent to the EPO: not validated, or not reported"
            : "Checking Turkish annual fees…"
          : "If the EP is granted, it can be validated in Türkiye",
        source: "EPO family (INPADOC)",
        related: 0,
      });
    if (tr.error) allNotes.push(["TR", `Türkiye: ${tr.error}`]);
  }
  if (targets.includes("EU")) {
    if (europe) {
      const spc = epExtra ? countedSpcs(epExtra.spc) : null;
      allRows.push({
        key: "EU",
        country: "European Union (EP)",
        patent: europe.patent.publicationNumber,
        status: europe.status.label,
        tone: "text-ink",
        term: europe.patent.filingDate ? formatDate(addMonths(europe.patent.filingDate, 240)) : "—",
        extra: spc?.text ? spc.text : epExtra ? "No SPC grant or application in the EPO data" : "Checking SPCs…",
        source: "European Patent Register (EPO)",
        related: 0,
      });
    } else allNotes.push(["EU", `Europe: ${d.europe && !d.europe.ok ? d.europe.error.message : "no EP in the family"}`]);
  }
  for (const [t, part, countries, source] of [
    ["US", d.us, { US: "United States" }, "EPO family + FDA Orange Book"],
    ["CA", d.canada, { CA: "Canada" }, "EPO family (INPADOC)"],
    ["LA", d.latin, LATIN_AMERICA, "EPO family (INPADOC)"],
    ["SA", d.saudi, { SA: "Saudi Arabia", GC: "GCC Patent Office (Saudi Arabia)" }, "EPO family (INPADOC)"],
    ["AE", d.saudi, { AE: "United Arab Emirates", GC: "GCC Patent Office (UAE)" }, "EPO family (INPADOC)"],
    ["CAM", d.latin, CENTRAL_AMERICA, "EPO family (INPADOC)"],
    ["EEU", d.east, { ...EASTERN_EUROPE, EA: "Eurasian patent (Russia, Belarus)" }, "EPO family (INPADOC) — EPC states are covered by the EP patent (see Europe)"],
  ] as const) {
    if (!targets.includes(t)) continue;
    const r = rowsFor(part, countries, source, t);
    allRows.push(...r.rows);
    const uae = t === "AE" && part?.ok ? uaeCheckText(part.data.uae, formatDate) : null;
    if (uae) allNotes.push([t, `${uae}. GCC patents (filed until 6 January 2021, also valid in the UAE) are not in this register: check gccpo.org by hand.`]);
    if (r.none.length) allNotes.push([t, `No family member in the EPO data: ${r.none.join(", ")}${uae ? "" : " (national registers not searched)"}.`]);
    if (r.error) allNotes.push([t, `${TARGET_LABEL[t]}: ${r.error}`]);
  }

  // Only the countries chosen above the table (none: the table asks for a choice).
  const targetOf = (r: Row): Target =>
    r.target ?? (r.key === "TR" || r.key === "EU" || r.key === "US" || r.key === "CA" || r.key === "SA" || r.key === "AE" || r.key === "CAM" || r.key === "EEU" ? r.key : "LA");
  const table = allRows.filter((r) => shown.includes(targetOf(r)));
  const notes = allNotes.filter(([t]) => shown.includes(t)).map(([, n]) => n);
  const pdfScope = shown.length ? shown : targets;

  return (
    <div>
      <section className="border-b border-line bg-white">
        <div className="mx-auto max-w-6xl px-5 py-6 sm:px-8">
          <p className="text-[12px] font-semibold tracking-[0.1em] text-orange-text uppercase">PIT Patent Search</p>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-[26px] font-semibold text-ink">{d.number}</h1>
            <PdfButton
              build={() => ({
                module: "PIT Patent Search",
                title: d.number,
                subtitle: [europe?.patent.title, europe?.patent.proprietors[0]?.name, ep && ep !== d.number ? `European patent of the family: ${ep}` : null].filter(Boolean).join(" · "),
                scope: pdfScope.length === TARGETS.length ? "All target countries" : pdfScope.map((t) => TARGET_LABEL[t]).join(", "),
                fileName: `PIT-${d.number}`,
                blocks: [
                  ...(europe
                    ? [
                        { kind: "heading" as const, text: "European patent" },
                        {
                          kind: "facts" as const,
                          items: [
                            { label: "Publication", value: europe.patent.publicationNumber },
                            { label: "Status", value: europe.status.label },
                            { label: "Filed", value: europe.patent.filingDate ? formatDate(europe.patent.filingDate) : "—" },
                            { label: "Granted", value: europe.patent.grantDate ? formatDate(europe.patent.grantDate) : "Not granted" },
                            { label: "Term (filing + 20 years)", value: europe.patent.filingDate ? formatDate(addMonths(europe.patent.filingDate, 240)) : "—" },
                            { label: "Proprietor", value: europe.patent.proprietors.map((p) => p.name).join("; ") || "—" },
                          ],
                        },
                      ]
                    : []),
                  { kind: "heading" as const, text: "Status in the target countries" },
                  {
                    kind: "table" as const,
                    columns: [
                      { title: "Country", width: 18 },
                      { title: "Patent / application", width: 22 },
                      { title: "Status", width: 18 },
                      { title: "Term ends", width: 14 },
                      { title: "Extension · listing · source", width: 34 },
                    ],
                    rows: (shown.length ? table : allRows).map((r) => [r.kind === "family" ? `${r.country} · INPADOC family` : r.country, r.patent, r.status, r.term, `${r.extra} · ${r.source}`]),
                  },
                  ...((shown.length ? notes : allNotes.map(([, n]) => n)).length ? [{ kind: "list" as const, items: shown.length ? notes : allNotes.map(([, n]) => n) }] : []),
                  ...(inLibrary.length
                    ? [
                        { kind: "heading" as const, text: "In the drug library" },
                        { kind: "list" as const, items: inLibrary.map((x) => `${x.record.title} · ${x.note} · ${x.tr}`) },
                      ]
                    : []),
                ],
              })}
            />
          </div>
          <p className="mt-1 text-[14px] text-mute">
            {europe?.patent.title ?? "Title not available"}
            {europe?.patent.proprietors[0]?.name ? ` · ${europe.patent.proprietors[0].name}` : ""}
            {ep && ep !== d.number ? ` · European patent of the family: ${ep}` : ""}
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-5 px-5 py-6 sm:px-8">
        <section aria-label="Status in the target countries" className="rounded-[8px] border border-line bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex items-center gap-2 text-[16px] font-semibold text-ink">
              <ChevronDown className={`size-4 transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden />
              Status in the target countries
            </button>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Countries to show">
              {TARGETS.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={shown.includes(t)}
                  onClick={() => toggle(t)}
                  className={`rounded-[8px] border px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                    shown.includes(t) ? "border-orange bg-orange text-white" : "border-black/15 bg-white text-ink hover:border-orange"
                  }`}
                >
                  {TARGET_LABEL[t]}
                </button>
              ))}
            </div>
          </div>
          {open &&
            (shown.length ? (
              <>
                <div className="overflow-x-auto border-t border-line">
                  <table className="w-full min-w-[820px] text-left text-[14px]">
                    <thead className="bg-sand text-[11.5px] font-semibold tracking-[0.06em] text-mute uppercase">
                      <tr>
                        <th className="px-4 py-2">Country</th>
                        <th className="px-3 py-2">Patent / application</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Term ends</th>
                        <th className="px-3 py-2">Extension · listing</th>
                      </tr>
                    </thead>
                    <tbody>
                      {table.map((r) => (
                        <tr key={r.key} className="border-t border-line align-top">
                          <th scope="row" className="px-4 py-2.5 text-left font-medium text-ink">
                            {r.country}
                            <span className={`mt-0.5 block w-fit rounded-full px-2 py-0.5 text-[11px] font-semibold ${r.kind === "family" ? "bg-[#E9EEF3] text-ink" : "bg-orange-50 text-orange-text"}`}>
                              {r.kind === "family" ? "INPADOC family" : r.kind === "direct" ? "Direct application" : "Record"}
                            </span>
                          </th>
                          <td className="px-3 py-2.5 whitespace-nowrap">{r.patent}</td>
                          <td className={`px-3 py-2.5 ${r.tone}`}>
                            {r.status}
                          </td>
                          <td className="px-3 py-2.5 tabular">{r.term}</td>
                          <td className="px-3 py-2.5 text-[12.5px] text-mute">
                            {r.extra}
                            <span className="block text-[11.5px]">{r.source}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {notes.map((n) => (
                  <p key={n} className="border-t border-line px-4 py-2 text-[12.5px] text-mute">
                    {n}
                  </p>
                ))}
              </>
            ) : (
              <p className="border-t border-line px-4 py-3 text-[14px] text-mute">Choose the countries to show.</p>
            ))}
        </section>

        {inLibrary.length > 0 && (
          <section className="rounded-[8px] border border-line bg-white px-4 py-3 text-[14px]">
            <h2 className="text-[15px] font-semibold text-ink">In the drug library</h2>
            <ul className="mt-1 space-y-1">
              {inLibrary.map((x, i) => (
                <li key={i}>
                  <a href={`/?q=${encodeURIComponent(x.record.title)}`} className="font-medium text-orange-text hover:underline">
                    {x.record.title}
                  </a>
                  <span className="text-mute"> · {x.note} · {x.tr}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {europe && (
        <div key={europe.retrievedAt + europe.normalizedNumber}>
          <section aria-label="European patent" className="relative isolate overflow-hidden bg-ink text-white">
            <div className="mx-auto max-w-6xl space-y-10 px-5 pt-10 pb-12 sm:px-8">
              <PatentOverview result={europe} />
            </div>
          </section>
          {europe.dataQuality.missing.length + europe.dataQuality.warnings.length > 0 && (
            <div className="mx-auto max-w-6xl px-5 pt-8 sm:px-8">
              <DataQualityNotice result={europe} />
            </div>
          )}
          <HorizontalTimeline result={europe} number="02" tone="white" />
          <ResultDeadlines
            result={europe}
            number="03"
            tone="sand"
            onEdit={() => {
              const c = resultToManualCase(europe);
              const key = historyKey("manual", c.publicationNumber);
              saveManualCase(key, c);
              window.location.assign(`/?manual=1&case=${encodeURIComponent(key)}`);
            }}
          />
          <OppositionPanel result={europe} number="04" tone="desk" />
          <AppealPanel result={europe} number="05" tone="desk" />
          <ClaimsPanel result={europe} number="06" tone="desk" />
          <div className="mx-auto max-w-6xl px-5 pt-6 pb-2 sm:px-8">
            <ResultFooter result={europe} />
          </div>
        </div>
      )}
    </div>
  );
}
