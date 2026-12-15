"use client";

import { useMemo, useState } from "react";
import { formatDate } from "@/lib/dates";
import { LATIN_AMERICA } from "@/lib/epo/familyParser";
import { futureRisk, OPEN_STATES, STATE_LABEL, type FutureRisk, type ResearchState } from "@/lib/jurisdictions/futureRisk";
import { REGISTRY_VERSION } from "@/lib/jurisdictions/registry";
import type { LibraryPatent } from "@/lib/library/model";
import type { DrugRegionPatents } from "@/lib/library/regions";

type Filter = "all" | "pct" | "ep" | "pending" | "restoration" | "unresolved";
const FILTERS: { key: Filter; label: string; states: ResearchState[] }[] = [
  { key: "all", label: "All", states: [] },
  { key: "pct", label: "National phase / Paris open", states: ["PCT_NATIONAL_PHASE_OPEN", "PARIS_PRIORITY_WINDOW_OPEN"] },
  { key: "ep", label: "EP validation possible", states: ["EP_VALIDATION_POSSIBLE"] },
  { key: "pending", label: "Pending · divisionals", states: ["DIVISIONAL_POSSIBLE"] },
  { key: "restoration", label: "Exceptional reinstatement", states: ["RESTORATION_POSSIBLE"] },
  { key: "unresolved", label: "Unresolved", states: ["REPORTING_DELAY_POSSIBLE", "SOURCE_UNAVAILABLE"] },
];

const COUNTRY_NAME: Record<string, string> = { TR: "Türkiye", US: "United States", CA: "Canada", ...LATIN_AMERICA };

export interface RiskInvention {
  patent: LibraryPatent;
  role: "Molecule" | "Restrictive";
}

/**
 * Future Risks: rights that could still arise for this product — per relevant invention (the
 * molecule patent and the library's restrictive patents) and country, from the jurisdiction
 * registry. Only open routes and unresolved records are listed; closed routes stay out.
 */
export function FutureRisks({
  family,
  inventions,
  areas,
  today,
  loading,
}: {
  family: DrugRegionPatents[] | null;
  inventions: RiskInvention[];
  areas: string[];
  today: string;
  loading: boolean;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const countries = useMemo(
    () => [...(areas.includes("TR") ? ["TR"] : []), ...(areas.includes("US") ? ["US"] : []), ...(areas.includes("CA") ? ["CA"] : []), ...(areas.includes("LA") ? Object.keys(LATIN_AMERICA) : [])],
    [areas],
  );
  const rows = useMemo(() => {
    const out: (FutureRisk & { subject: string; role: string })[] = [];
    for (const inv of inventions) {
      const f = family?.find((x) => inv.patent.ep && x.ep.replace(/[A-Z]\d?$/, "") === inv.patent.ep.replace(/[A-Z]\d?$/, ""));
      if (!f) continue;
      for (const c of countries) {
        const r = futureRisk({ family: f, country: c, today, trValidity: inv.patent.tr_validity });
        if (r.states.some((s) => OPEN_STATES.has(s) || s === "SOURCE_UNAVAILABLE")) out.push({ ...r, subject: inv.patent.subject?.slice(0, 60) ?? "—", role: inv.role });
      }
    }
    return out.sort((a, b) => (a.nextDeadline ?? "9999").localeCompare(b.nextDeadline ?? "9999") || a.country.localeCompare(b.country));
  }, [family, inventions, countries, today]);
  const shown = filter === "all" ? rows : rows.filter((r) => r.states.some((s) => FILTERS.find((f) => f.key === filter)!.states.includes(s)));
  const soon = (d: string | null) => !!d && Date.parse(d) - Date.parse(today) < 90 * 86_400_000;

  return (
    <section aria-label="Future risks" className="rounded-[10px] border border-line bg-white">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-5 py-3 sm:px-6">
        <h2 className="text-[17px] font-medium text-ink">Future risks</h2>
        <span className="text-[12px] text-mute">Jurisdiction registry {REGISTRY_VERSION} · WIPO PCT time limits</span>
      </div>
      <div className="flex flex-wrap gap-2 px-5 pt-3 sm:px-6">
        {FILTERS.map((f) => {
          const n = f.key === "all" ? rows.length : rows.filter((r) => r.states.some((s) => f.states.includes(s))).length;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`h-7 rounded-full border px-3 text-[12.5px] font-medium ${filter === f.key ? "border-ink bg-ink text-white" : "border-line text-ink hover:border-ink/40"}`}
            >
              {f.label} ({n})
            </button>
          );
        })}
      </div>
      {loading ? (
        <p className="animate-pulse px-5 py-4 text-[13.5px] text-mute sm:px-6">Reading the patent families…</p>
      ) : !shown.length ? (
        <p className="px-5 py-4 text-[13.5px] text-mute sm:px-6">
          No open filing route found for the selected countries. This does not mean no national application exists: closed routes and
          unreported entries are not listed as rights.
        </p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[880px] text-left text-[13.5px]">
            <thead>
              <tr className="text-[11.5px] font-semibold tracking-[0.08em] text-mute uppercase">
                <th className="px-5 py-2 sm:px-6">Patent / WO</th>
                <th className="py-2 pr-4">Country</th>
                <th className="py-2 pr-4">Subject</th>
                <th className="py-2 pr-4">Current stage</th>
                <th className="py-2 pr-4">Next deadline</th>
                <th className="py-2 pr-4">Potential expiry</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r, i) => (
                <tr key={`${r.ep}-${r.country}-${i}`} className="border-t border-line align-top">
                  <td className="px-5 py-2 sm:px-6">
                    <span className="font-medium text-ink">{r.ep}</span>
                    {r.wo && <span className="block text-[12px] text-mute">{r.wo}</span>}
                    <span className="block text-[11.5px] text-mute">{r.role}</span>
                  </td>
                  <td className="py-2 pr-4">{COUNTRY_NAME[r.country] ?? r.country}</td>
                  <td className="max-w-[220px] py-2 pr-4 text-mute">{r.subject}</td>
                  <td className="py-2 pr-4">
                    {r.states
                      .filter((s) => s !== "ENTRY_WINDOW_CLOSED" || r.states.length === 1)
                      .map((s) => (
                        <span key={s} className={`block ${s === "RESTORATION_POSSIBLE" || s === "REPORTING_DELAY_POSSIBLE" || s === "SOURCE_UNAVAILABLE" ? "text-[#8a5a00]" : "text-ink"}`}>
                          {STATE_LABEL[s]}
                        </span>
                      ))}
                    <details className="text-[12px] text-mute">
                      <summary className="cursor-pointer">{r.route}</summary>
                      {r.notes.map((n, k) => (
                        <p key={k}>{n}</p>
                      ))}
                      <p>{r.basis}</p>
                    </details>
                  </td>
                  <td className={`py-2 pr-4 tabular ${soon(r.nextDeadline) ? "font-semibold text-orange-text" : ""}`}>
                    {r.nextDeadline ? formatDate(r.nextDeadline) : <span className="text-mute">No deadline</span>}
                  </td>
                  <td className="py-2 pr-4 tabular">
                    {r.potentialEnd ? (
                      <>
                        {r.potentialEnd.exact ? "" : "≤ "}
                        {formatDate(r.potentialEnd.date)}
                        {!r.potentialEnd.exact && <span className="block text-[11.5px] text-mute">filing date not known</span>}
                      </>
                    ) : (
                      <span className="text-mute">Not determined</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
