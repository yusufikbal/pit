"use client";

import { useEffect, useState, type ReactNode } from "react";
import { formatDate } from "@/lib/dates";
import type { EntryCase, EntryRow, Fact } from "@/lib/library/entry";
import type { FocusCell } from "@/lib/library/focus";

const FOCUS_TONE: Record<FocusCell["tone"], string> = { ink: "text-ink", mute: "text-mute", warn: "text-[#8a5a00]" };

/** What was searched for one country, for the coverage column and its drawer. */
export interface Coverage {
  label: "Multiple sources checked" | "Partial coverage" | "Limited coverage" | "Source unavailable" | "Review required";
  checked: string[];
  missing: string[];
}

type Drawer = { title: string; rows: [string, ReactNode][]; notes?: string[] };

const isYear = (d: string) => /^\d{4}$/.test(d);
const show = (d: string) => (isYear(d) ? d : formatDate(d));

/** A fact as a primary date and a short secondary label. */
function factCell(f: Fact | undefined, today: string): { main: string; sub: string | null; tone: string } {
  if (!f) return { main: "Not applicable", sub: null, tone: "text-mute" };
  if (f.state === "date" && f.date) {
    const past = (isYear(f.date) ? `${f.date}-12-31` : f.date) < today;
    const sub = past ? "Expired" : /\bSPC\b/i.test(f.source) ? "SPC included" : /\bCSP\b/.test(f.source) ? "CSP included" : /estimate/i.test(f.source) ? "Estimate" : null;
    return { main: show(f.date), sub, tone: past ? "text-mute" : "text-ink" };
  }
  if (f.state === "ended") return { main: "Expired", sub: null, tone: "text-mute" };
  if (f.state === "none") return { main: "None on record", sub: null, tone: "text-mute" };
  return { main: "Review", sub: f.source.startsWith("Review") ? "candidates" : "not identified", tone: "text-[#8a5a00]" };
}

function caseCell(c: EntryCase): { main: string; tone: string } {
  if (c.unknown) return { main: "Assessment incomplete", tone: "text-[#8a5a00]" };
  if (!c.date) return { main: c.none ? "None on record" : "Ended", tone: "text-mute" };
  return { main: show(c.date), tone: "text-ink font-medium" };
}

const COVERAGE_TONE: Record<Coverage["label"], string> = {
  "Multiple sources checked": "text-[#256B42]",
  "Partial coverage": "text-ink",
  "Limited coverage": "text-[#8a5a00]",
  "Source unavailable": "text-[#A12F2F]",
  "Review required": "text-[#8a5a00]",
};

/**
 * Overview: one row per country with the principal protection dates. Every value opens the evidence
 * drawer (source, basis, conditions) without leaving the table.
 */
export function CountryOverview({
  rows,
  today,
  loading,
  coverage,
  moleculeLabel,
  detailed,
  notes = [],
  focus = {},
}: {
  rows: EntryRow[];
  today: string;
  loading: boolean;
  coverage: Record<string, Coverage>;
  moleculeLabel: string;
  /** The detailed tables (shown under a toggle). */
  detailed: ReactNode;
  /** Short notes shown under the table (e.g. selected countries without rows). */
  notes?: string[];
  /** SPC / extension and product on the market, per row key. */
  focus?: Record<string, { extension: FocusCell; product: FocusCell }>;
}) {
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [showDetail, setShowDetail] = useState(false);

  const openFact = (country: string, what: string, f: Fact | undefined) =>
    f &&
    setDrawer({
      title: `${country} · ${what}`,
      rows: [
        ["Value", factCell(f, today).main],
        ["State", f.state === "date" ? "Date on record" : f.state === "ended" ? "Ended" : f.state === "none" ? "None on record" : "Not determined"],
        ["Source and basis", f.source],
      ],
    });
  const openCase = (country: string, what: string, c: EntryCase | null, extra?: string[]) =>
    setDrawer({
      title: `${country} · ${what}`,
      rows: c ? [["Value", caseCell(c).main], ["Responsible right / reason", c.reason]] : [["Value", "None found"]],
      notes: extra,
    });

  return (
    <section aria-label="Country comparison" className="rounded-[6px] border border-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <h2 className="text-[15px] font-semibold text-ink">Overview</h2>
        <span className="flex items-center gap-3 text-[12.5px] text-mute">
          {loading && <span className="animate-pulse">Sources still loading — values may change</span>}
          <button type="button" onClick={() => setShowDetail((v) => !v)} aria-expanded={showDetail} className="font-medium text-orange-text hover:underline">
            {showDetail ? "Simple view" : "Detailed view"}
          </button>
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1040px] border-collapse text-left text-[13.5px]">
          <thead className="sticky top-0 bg-sand text-[11.5px] font-semibold tracking-[0.06em] text-mute uppercase">
            <tr>
              <th className="sticky left-0 bg-sand px-4 py-2">Country</th>
              <th className="px-3 py-2">{moleculeLabel}</th>
              <th className="px-3 py-2">SPC / extension</th>
              <th className="px-3 py-2">Product on market</th>
              <th className="px-3 py-2">Data protection</th>
              <th className="px-3 py-2">Restrictive patents</th>
              <th className="px-3 py-2">Earliest generic entry</th>
              <th className="px-3 py-2">Coverage</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const m = factCell(r.molecule, today);
              const dp = factCell(r.dataProtection, today);
              const mp = r.marketProtection ? factCell(r.marketProtection, today) : null;
              const w = caseCell(r.worst);
              const cov = coverage[r.key];
              const Cell = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
                <td className="px-3 py-2 align-top">
                  <button type="button" onClick={onClick} className="block w-full rounded-[3px] text-left hover:bg-sand focus-visible:outline-2 focus-visible:outline-orange">
                    {children}
                  </button>
                </td>
              );
              return (
                <tr key={r.key} className="border-t border-line">
                  <th scope="row" className="sticky left-0 bg-white px-4 py-2 text-left align-top font-medium text-ink">
                    {r.label}
                  </th>
                  <Cell onClick={() => openFact(r.label, moleculeLabel, r.molecule)}>
                    <span className={`block tabular ${m.tone}`}>{m.main}</span>
                    {m.sub && <span className="block text-[11.5px] text-mute">{m.sub}</span>}
                  </Cell>
                  {(["extension", "product"] as const).map((k) => {
                    const f = focus[r.key]?.[k];
                    return f ? (
                      <Cell key={k} onClick={() => setDrawer({ title: `${r.label} · ${k === "extension" ? "SPC / extension" : "Product on market"}`, rows: [["Value", f.main], ...f.detail] })}>
                        <span className={`block ${FOCUS_TONE[f.tone]}`}>{f.main}</span>
                        {f.sub && <span className="block text-[11.5px] text-mute">{f.sub}</span>}
                      </Cell>
                    ) : (
                      <td key={k} className="px-3 py-2 align-top text-mute">—</td>
                    );
                  })}
                  <Cell
                    onClick={() =>
                      setDrawer({
                        title: `${r.label} · Data protection`,
                        rows: [
                          ["Data protection", `${dp.main} — ${r.dataProtection.source}`],
                          ...(r.marketProtection ? [["Market protection", `${mp!.main} — ${r.marketProtection.source}`] as [string, ReactNode]] : []),
                          ...(r.orphan && r.orphan.state !== "unknown" ? [["Orphan market exclusivity", `${factCell(r.orphan, today).main} — ${r.orphan.source}`] as [string, ReactNode]] : []),
                        ],
                      })
                    }
                  >
                    <span className={`block tabular ${dp.tone}`}>{dp.main}</span>
                    {mp ? (
                      <span className="block text-[11.5px] text-mute">Market protection {mp.main}</span>
                    ) : (
                      dp.sub && <span className="block text-[11.5px] text-mute">{dp.sub}</span>
                    )}
                    {r.orphan?.state === "date" && <span className="block text-[11.5px] text-mute">Orphan exclusivity {show(r.orphan.date!)}</span>}
                  </Cell>
                  <Cell
                    onClick={() =>
                      setDrawer({
                        title: `${r.label} · Restrictive patents`,
                        rows: [
                          ["Confirmed, still running", String(r.counts.confirmed)],
                          ["Pending applications", String(r.counts.pending)],
                          ["Future entries possible", String(r.counts.future)],
                          ["Unresolved", String(r.counts.unresolved)],
                        ],
                        notes: r.unresolved,
                      })
                    }
                  >
                    <span className="block tabular text-ink">{r.counts.confirmed ? `${r.counts.confirmed} in force` : "None in force"}</span>
                    {(r.counts.pending > 0 || r.counts.unresolved > 0) && (
                      <span className="block text-[11.5px] text-mute">
                        {[r.counts.pending ? `${r.counts.pending} pending` : "", r.counts.unresolved ? `${r.counts.unresolved} to review` : ""].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </Cell>
                  <Cell
                    onClick={() =>
                      openCase(r.label, "Earliest generic entry (confirmed rights)", r.worst, [
                        r.pending ? `Pending scenario: ${caseCell(r.pending).main} — ${r.pending.reason}` : "No pending application scenario.",
                        r.future ? `Future entry scenario: ${caseCell(r.future).main} — ${r.future.reason}` : "No open filing route found.",
                      ])
                    }
                  >
                    <span className={`block tabular ${w.tone}`}>{w.main}</span>
                    {(r.pending || r.future) && <span className="block text-[11.5px] text-[#8a5a00]">+ scenario {caseCell((r.pending ?? r.future)!).main}</span>}
                  </Cell>
                  <Cell
                    onClick={() =>
                      cov &&
                      setDrawer({
                        title: `${r.label} · Research coverage`,
                        rows: [
                          ["Assessment", cov.label],
                          ["Sources checked", cov.checked.join(" · ") || "None"],
                          ["Not available", cov.missing.join(" · ") || "—"],
                        ],
                      })
                    }
                  >
                    <span className={`block text-[12.5px] ${cov ? COVERAGE_TONE[cov.label] : "text-mute"}`}>{cov?.label ?? "Not assessed"}</span>
                  </Cell>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {notes.map((n) => (
        <p key={n} className="border-t border-line px-4 py-2 text-[12.5px] text-mute">
          {n}
        </p>
      ))}
      {showDetail && <div className="space-y-6 border-t border-line p-4">{detailed}</div>}
      {drawer && <EvidenceDrawer drawer={drawer} onClose={() => setDrawer(null)} />}
    </section>
  );
}

/** Right-side evidence drawer: keeps the table in place; Esc or the button closes it. */
export function EvidenceDrawer({ drawer, onClose }: { drawer: Drawer; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={drawer.title}>
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-[#142B35]/20" />
      <aside className="relative h-full w-full max-w-[440px] overflow-y-auto border-l border-line bg-white p-5 shadow-[-8px_0_24px_rgba(20,43,53,0.08)]">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-[15px] font-semibold text-ink">{drawer.title}</h3>
          <button type="button" onClick={onClose} className="text-[13px] text-mute hover:text-ink">
            Close · Esc
          </button>
        </div>
        <dl className="mt-4 space-y-3 text-[13.5px]">
          {drawer.rows.map(([k, v]) => (
            <div key={k}>
              <dt className="text-[11.5px] font-semibold tracking-[0.06em] text-mute uppercase">{k}</dt>
              <dd className="mt-0.5 whitespace-pre-line text-ink">{v}</dd>
            </div>
          ))}
        </dl>
        {drawer.notes && drawer.notes.length > 0 && (
          <ul className="mt-4 list-disc space-y-1 pl-5 text-[13px] text-mute">
            {drawer.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}
