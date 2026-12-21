"use client";

import { useMemo, useState, type ReactNode } from "react";
import { formatDate } from "@/lib/dates";
import { verificationOf, type Blocker, type EntryRow, type Fact, type Verification } from "@/lib/library/entry";
import type { FocusCell } from "@/lib/library/focus";
import type { Coverage } from "../v2/CountryOverview";
import type { Report, ReportBlock } from "@/lib/pdf/report";
import { PdfButton } from "./PdfButton";

const isYear = (d: string) => /^\d{4}$/.test(d);
const show = (d: string) => (isYear(d) ? d : formatDate(d));
const past = (d: string, today: string) => (isYear(d) ? `${d}-12-31` : d) < today;

/** A protection in plain words: "Until …", "Ended …", "Not in force since …", "None". */
function plain(f: Fact | undefined, today: string): { text: string; tone: string } {
  if (!f) return { text: "Not applicable", tone: "text-mute" };
  if (f.state === "date" && f.date) return past(f.date, today) ? { text: `Ended ${show(f.date)}`, tone: "text-mute" } : { text: `Until ${show(f.date)}`, tone: "text-ink" };
  if (f.state === "ended") return { text: f.date ? `Not in force since ${show(f.date)}` : "Not in force", tone: "text-mute" };
  if (f.state === "none") return { text: "None", tone: "text-mute" };
  return { text: "Not determined", tone: "text-[#8a5a00]" };
}

const STATUS: Record<Blocker["status"], { label: string; tone: string }> = {
  "in-force": { label: "In force", tone: "bg-[#FDEBEB] text-[#A12F2F]" },
  pending: { label: "Pending", tone: "bg-[#FFF3DC] text-[#8a5a00]" },
  assumed: { label: "Not confirmed", tone: "bg-[#FFF3DC] text-[#8a5a00]" },
  related: { label: "INPADOC family", tone: "bg-[#E9EEF3] text-ink" },
  "may-enter": { label: "May be filed", tone: "bg-sand text-mute" },
};

/** Worst case: CALCULATED when only confirmed rights and official / calculated dates decide it; ESTIMATED otherwise. */
function worstVerification(row: EntryRow): Verification {
  const top = row.blockers[0];
  if (top && top.end === row.worstCase.date && top.status !== "in-force") return "ESTIMATED";
  const facts = [row.molecule, row.dataProtection, row.marketProtection].filter((f): f is Fact => !!f && f.state === "date" && f.date === row.worstCase.date);
  if (facts.some((f) => ["UNVERIFIED", "ESTIMATED", "LIBRARY_ONLY"].includes(verificationOf(f)))) return "ESTIMATED";
  return row.worstCase.date ? "CALCULATED" : row.blockers.length ? "ESTIMATED" : "CALCULATED";
}

/** Direct applications first, then the INPADOC family with the same weight, then filings still possible. */
const BLOCKER_GROUPS: { key: string; title: string; statuses: Blocker["status"][] }[] = [
  { key: "direct", title: "Direct applications", statuses: ["in-force", "pending", "assumed"] },
  { key: "family", title: "INPADOC family", statuses: ["related"] },
  { key: "future", title: "May still be filed", statuses: ["may-enter"] },
];

function BlockerRow({ b }: { b: Blocker }) {
  return (
    <li className="grid gap-x-4 gap-y-0.5 py-2.5 sm:grid-cols-[150px_1fr_110px_120px] sm:items-baseline">
      {b.link ? (
        <a href={`/?q=${encodeURIComponent(b.link)}`} className="text-[14px] font-medium text-orange-text tabular underline-offset-4 hover:underline" title={`Open ${b.link} in PIT Patent Search`}>
          {b.id}
        </a>
      ) : (
        <span className="text-[14px] font-medium text-ink tabular">{b.id}</span>
      )}
      <span className="text-[13.5px] text-ink">
        {b.what || "Patent"}
        {b.category && b.category !== "Not classified" && <span className="ml-1.5 text-[11.5px] text-mute">· {b.category}</span>}
        <span className="block text-[12.5px] text-mute">{b.note}</span>
      </span>
      <span className="text-[14px] text-ink tabular">{show(b.end)}</span>
      <span>
        <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${STATUS[b.status].tone}`}>{STATUS[b.status].label}</span>
      </span>
    </li>
  );
}

const VERIFY_TONE: Record<Verification, string> = {
  OFFICIAL: "bg-[#E8F3EC] text-[#256B42]",
  CALCULATED: "bg-[#E9EEF3] text-ink",
  ESTIMATED: "bg-[#FFF3DC] text-[#8a5a00]",
  UNVERIFIED: "bg-sand text-mute",
  CONFLICTING: "bg-[#FDEBEB] text-[#A12F2F]",
  NOT_APPLICABLE: "bg-sand text-mute",
  LIBRARY_ONLY: "bg-[#F1ECF7] text-[#5B3D86]",
  NO_RECORD: "bg-sand text-mute",
  SOURCE_UNAVAILABLE: "bg-sand text-mute",
  REVIEW: "bg-[#FFF3DC] text-[#8a5a00]",
};
const VERIFY_LABEL: Record<Verification, string> = {
  OFFICIAL: "Officially verified",
  CALCULATED: "Calculated from verified data",
  ESTIMATED: "Estimated",
  UNVERIFIED: "Not determined",
  CONFLICTING: "Conflicting evidence",
  NOT_APPLICABLE: "Not applicable",
  LIBRARY_ONLY: "Library only",
  NO_RECORD: "No record found",
  SOURCE_UNAVAILABLE: "Source unavailable",
  REVIEW: "Requires manual review",
};
const VERIFY_HELP: Record<Verification, string> = {
  OFFICIAL: "Stated by an official source",
  CALCULATED: "Computed from official inputs with the applicable rule",
  ESTIMATED: "Rests on an assumption or a missing input",
  UNVERIFIED: "Not in the sources PIT reads",
  CONFLICTING: "Sources disagree; not resolved",
  NOT_APPLICABLE: "The protection does not exist here",
  LIBRARY_ONLY: "From the PIT library; not confirmed by an official source",
  NO_RECORD: "The sources searched have no record — not the same as no patent or expired",
  SOURCE_UNAVAILABLE: "The official source could not be read",
  REVIEW: "The legal basis or the facts need a person's review",
};
function Badge({ v }: { v: Verification }) {
  return (
    <span title={VERIFY_HELP[v]} className={`ml-2 inline-block rounded-full px-1.5 py-px align-[2px] text-[10px] font-semibold tracking-[0.04em] uppercase ${VERIFY_TONE[v]}`}>
      {VERIFY_LABEL[v]}
    </span>
  );
}

/** The four answers first: molecule patent, data protection, other constraining patents, earliest potential launch. */
function Summary({ row, today }: { row: EntryRow; today: string }) {
  const mol = plain(row.molecule, today);
  const dp = plain(row.dataProtection, today);
  const others = row.blockers.filter((b) => b.status === "in-force" || b.status === "pending");
  const launch = row.launch;
  const cell = (label: string, value: string, v?: Verification, sub?: string) => (
    <div className="min-w-0 px-4 py-3">
      <p className="text-[11.5px] font-semibold tracking-[0.06em] text-mute uppercase">{label}</p>
      <p className="mt-0.5 text-[16px] font-semibold text-ink tabular">
        {value}
        {v && <Badge v={v} />}
      </p>
      {sub && <p className="mt-0.5 text-[12px] leading-snug text-mute">{sub}</p>}
    </div>
  );
  return (
    <div className="grid divide-y divide-line border-b border-line sm:grid-cols-4 sm:divide-x sm:divide-y-0">
      {cell("Molecule patent expiry", mol.text, verificationOf(row.molecule))}
      {cell("Data protection expiry", dp.text, verificationOf(row.dataProtection))}
      {cell(
        "Other constraining patents",
        others.length ? `${others.length} · until ${show(others[0].end)}` : "None found",
        undefined,
        others.length ? `${others.filter((b) => b.category && !["Compound", "Salt / polymorph", "Combination"].includes(b.category)).length} product-specific (formulation, use, process, device…)` : undefined,
      )}
      {launch &&
        cell(
          "Earliest potential launch",
          launch.status === "open" ? "Not determined" : launch.date ? show(launch.date) : "Open now",
          launch.status === "verified" ? "CALCULATED" : launch.status === "provisional" ? "ESTIMATED" : "REVIEW",
          launch.reason,
        )}
    </div>
  );
}

/** Research estimates: kept apart from verified values; never used for the dates above. */
function Estimates({ row }: { row: EntryRow }) {
  if (!row.estimates?.length) return null;
  return (
    <details className="border-t border-line px-5 py-3">
      <summary className="cursor-pointer text-[13.5px] font-medium text-ink">Research estimates ({row.estimates.length}) — not verified, not used for the dates above</summary>
      <ul className="mt-2 space-y-1.5 text-[12.5px] text-mute">
        {row.estimates.map((e, i) => (
          <li key={i}>
            <span className="text-ink">
              {e.what}: {show(e.date)}
            </span>{" "}
            — {e.basis}
          </li>
        ))}
      </ul>
    </details>
  );
}

function Line({ label, value, tone = "text-ink", sub, verify }: { label: string; value: ReactNode; tone?: string; sub?: ReactNode; verify?: Verification }) {
  return (
    <div className="grid gap-x-6 gap-y-0.5 border-t border-line py-3 first:border-t-0 sm:grid-cols-[190px_1fr]">
      <dt className="text-[13.5px] text-mute">{label}</dt>
      <dd className="min-w-0">
        <span className={`text-[16px] font-medium ${tone}`}>{value}</span>
        {verify && <Badge v={verify} />}
        {sub && <span className="mt-0.5 block text-[12.5px] leading-snug whitespace-pre-line text-mute">{sub}</span>}
      </dd>
    </div>
  );
}

/**
 * The result for one country at a time: the four facts that matter, then PIT's worst case with
 * every patent that could still stop a generic, each with PIT's assessment.
 */
export function CountryPages({
  rows,
  focus,
  coverage,
  today,
  loading,
  moleculeLabel,
  notes = [],
  empty,
  report,
}: {
  rows: EntryRow[];
  focus: Record<string, { extension: FocusCell; product: FocusCell }>;
  coverage: Record<string, Coverage>;
  today: string;
  loading: boolean;
  moleculeLabel: string;
  notes?: string[];
  /** Shown when there is no row (e.g. a Latin American country with no family member). */
  empty?: string;
  /** Title lines of the PDF report. */
  report?: { title: string; subtitle: string; scope: string };
}) {
  const [all, setAll] = useState(false);
  const [key, setKey] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return new URL(window.location.href).searchParams.get("cc") ?? "";
  });
  const row = useMemo(() => rows.find((r) => r.key === key) ?? rows[0], [rows, key]);
  const pick = (k: string) => {
    setKey(k);
    setAll(false);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("cc", k);
      window.history.replaceState(window.history.state, "", url);
    } catch {
      /* not kept */
    }
  };
  if (!row) return <p className="rounded-[10px] border border-line bg-white px-5 py-4 text-[14.5px] text-ink">{empty ?? (loading ? "Loading the sources…" : "No result for this country.")}</p>;
  const f = focus[row.key];
  const cov = coverage[row.key];
  const mol = plain(row.molecule, today);
  const dp = plain(row.dataProtection, today);
  const mp = row.marketProtection ? plain(row.marketProtection, today) : null;
  const w = row.worstCase;

  return (
    <section aria-label="Countries" className="space-y-4">
      {rows.length > 1 && (
      <div role="tablist" aria-label="Country" className="flex flex-wrap gap-1.5">
        {rows.map((r) => (
          <button
            key={r.key}
            role="tab"
            type="button"
            aria-selected={r.key === row.key}
            onClick={() => pick(r.key)}
            className={`rounded-[8px] border px-3.5 py-2 text-[14px] font-medium transition-colors ${
              r.key === row.key ? "border-orange bg-orange text-white" : "border-black/12 bg-white text-ink hover:border-orange"
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>
      )}

      <article className="rounded-[10px] border border-line bg-white">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h2 className="text-[20px] font-semibold text-ink">{row.label}</h2>
            {loading && <span className="animate-pulse text-[12.5px] text-mute">Sources still loading — values may change</span>}
          </div>
          {report && <PdfButton disabled={loading} build={() => drugReport(rows, focus, coverage, today, moleculeLabel, report)} />}
        </header>

        <Summary row={row} today={today} />
        <dl className="px-5">
          <Line label={moleculeLabel} value={mol.text} tone={mol.tone} sub={row.molecule.source} verify={verificationOf(row.molecule)} />
          {f && <Line label="SPC / extension" value={f.extension.main + (f.extension.sub ? ` · ${f.extension.sub}` : "")} sub={f.extension.detail.map(([k, v]) => `${k}: ${v}`).join(" · ")} />}
          {f && <Line label="Product on market" value={f.product.main + (f.product.sub ? ` · ${f.product.sub}` : "")} sub={f.product.detail.map(([k, v]) => `${k}: ${v}`).join(" · ")} />}
          <Line
            label="Data protection"
            value={dp.text}
            tone={dp.tone}
            verify={verificationOf(row.dataProtection)}
            sub={
              <>
                {row.dataProtection.source}
                {mp && row.marketProtection && (
                  <span className="mt-1 block">
                    <span className="text-ink">Market protection: {mp.text}</span> — {row.marketProtection.source}
                  </span>
                )}
                {row.orphan?.state === "date" && (
                  <span className="mt-1 block">
                    <span className="text-ink">Orphan market exclusivity: {plain(row.orphan, today).text}</span> — {row.orphan.source}
                  </span>
                )}
              </>
            }
          />
        </dl>

        <Estimates row={row} />
        <div className="border-t-2 border-orange/50 bg-[#FFF8F2] px-5 py-4">
          <p className="text-[12px] font-semibold tracking-[0.08em] text-orange-text uppercase">Worst case</p>
          <p className="mt-1 text-[26px] leading-tight font-semibold text-ink tabular">
            {w.date ? show(w.date) : "Nothing found that would still block a generic"}
            <Badge v={worstVerification(row)} />
          </p>
          {w.date && <p className="mt-1 text-[13.5px] text-mute">Longest-running right: {w.by}</p>}
          {row.worst.date && w.date && row.worst.date !== w.date && !row.worst.unknown && (
            <p className="mt-1 text-[13px] text-mute">Counting confirmed rights only: {show(row.worst.date)}.</p>
          )}
        </div>

        <div className="px-5 py-4">
          <h3 className="text-[14.5px] font-semibold text-ink">
            Patents that could block a generic {row.blockers.length ? `(${row.blockers.length})` : ""}
          </h3>
          {row.blockers.length ? (
            BLOCKER_GROUPS.map((g) => {
              const list = row.blockers.filter((b) => g.statuses.includes(b.status));
              if (!list.length) return null;
              const open = all || list.length <= 8;
              return (
                <div key={g.key} className="mt-3">
                  <p className="text-[12px] font-semibold tracking-[0.06em] text-mute uppercase">
                    {g.title} ({list.length})
                  </p>
                  <ul className="mt-1 divide-y divide-line">
                    {(open ? list : list.slice(0, 8)).map((b, i) => (
                      <BlockerRow key={`${b.id}-${i}`} b={b} />
                    ))}
                  </ul>
                </div>
              );
            })
          ) : (
            <p className="mt-1 text-[13.5px] text-mute">{loading ? "Still loading." : "None found in the library, the patent families or the national listings PIT reads."}</p>
          )}
          {BLOCKER_GROUPS.some((g) => row.blockers.filter((b) => g.statuses.includes(b.status)).length > 8) && (
            <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 text-[13px] font-medium text-orange-text hover:underline">
              {all ? "Show the 8 longest-running of each group" : "Show all"}
            </button>
          )}
          {row.cleared.length > 0 && (
            <details className="mt-3">
              <summary className="cursor-pointer text-[13px] text-mute">Checked and not blocking here ({row.cleared.length})</summary>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[12.5px] text-mute">
                {row.cleared.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </details>
          )}
        </div>

        {cov && (
          <p className="border-t border-line px-5 py-2.5 text-[12px] text-mute">
            Sources checked: {cov.checked.join(" · ") || "none"}
            {cov.missing.length > 0 && <> · Not available to PIT: {cov.missing.join(" · ")}</>}
          </p>
        )}
      </article>
      {notes.map((n) => (
        <p key={n} className="text-[12.5px] text-mute">
          {n}
        </p>
      ))}
    </section>
  );
}

/** The country result(s) as a PDF report: the same facts, worst case and blocking patents. */
function drugReport(
  rows: EntryRow[],
  focus: Record<string, { extension: FocusCell; product: FocusCell }>,
  coverage: Record<string, Coverage>,
  today: string,
  moleculeLabel: string,
  head: { title: string; subtitle: string; scope: string },
): Report {
  const blocks: ReportBlock[] = [];
  for (const row of rows) {
    const f = focus[row.key];
    if (rows.length > 1) blocks.push({ kind: "heading", text: row.label });
    const dp = plain(row.dataProtection, today).text;
    blocks.push({
      kind: "facts",
      items: [
        { label: moleculeLabel, value: `${plain(row.molecule, today).text} · ${verificationOf(row.molecule)}`, sub: row.molecule.source },
        ...(f
          ? [
              { label: "SPC / extension", value: f.extension.main + (f.extension.sub ? ` · ${f.extension.sub}` : ""), sub: f.extension.detail.map(([k, v]) => `${k}: ${v}`).join(" · ") },
              { label: "Product on market", value: f.product.main + (f.product.sub ? ` · ${f.product.sub}` : ""), sub: f.product.detail.map(([k, v]) => `${k}: ${v.replace(/\n/g, "; ")}`).join(" · ") },
            ]
          : []),
        {
          label: "Data protection",
          value: `${dp} · ${verificationOf(row.dataProtection)}`,
          sub: [
            row.dataProtection.source,
            row.marketProtection ? `Market protection: ${plain(row.marketProtection, today).text} — ${row.marketProtection.source}` : "",
            row.orphan?.state === "date" ? `Orphan market exclusivity: ${plain(row.orphan, today).text}` : "",
          ]
            .filter(Boolean)
            .join(" · "),
        },
      ],
    });
    if (row.launch)
      blocks.push({
        kind: "box",
        label: "Earliest potential launch",
        value: `${row.launch.status === "open" ? "Not determined" : row.launch.date ? show(row.launch.date) : "Open now"} · ${row.launch.status}`,
        sub: [row.launch.reason, "From the molecule patent, regulatory protection and in-force compound / salt / combination patents only."],
      });
    if (row.estimates?.length)
      blocks.push({ kind: "text", text: `Research estimates (not verified, not used for the dates): ${row.estimates.map((e) => `${e.what} ${show(e.date)} — ${e.basis}`).join("; ")}` });
    const w = row.worstCase;
    blocks.push({
      kind: "box",
      label: "Worst case",
      value: `${w.date ? show(w.date) : "Nothing found that would still block a generic"} · ${worstVerification(row)}`,
      sub: [
        ...(w.date ? [`Longest-running right: ${w.by}`] : []),
        ...(row.worst.date && w.date && row.worst.date !== w.date && !row.worst.unknown ? [`Counting confirmed rights only: ${show(row.worst.date)}.`] : []),
      ],
    });
    blocks.push({ kind: "heading", text: `Patents that could block a generic (${row.blockers.length})` });
    if (!row.blockers.length) blocks.push({ kind: "text", text: "None found in the library, the patent families or the national listings PIT reads." });
    for (const g of BLOCKER_GROUPS) {
      const list = row.blockers.filter((b) => g.statuses.includes(b.status));
      if (!list.length) continue;
      blocks.push({ kind: "text", text: `${g.title} (${list.length})` });
      blocks.push({
        kind: "table",
        columns: [
          { title: "Patent / application", width: 26 },
          { title: "Protects", width: 30 },
          { title: "Ends", width: 14 },
          { title: "PIT assessment", width: 40 },
        ],
        rows: list.map((b) => [b.id, b.what || "Patent", show(b.end), b.note.toLowerCase().startsWith(STATUS[b.status].label.toLowerCase()) ? b.note : `${STATUS[b.status].label} — ${b.note}`]),
      });
    }
    if (row.cleared.length) {
      blocks.push({ kind: "text", text: "Checked and not blocking here:", muted: true });
      blocks.push({ kind: "list", items: row.cleared });
    }
    const cov = coverage[row.key];
    if (cov)
      blocks.push({
        kind: "text",
        muted: true,
        text: `Sources checked: ${cov.checked.join(" · ") || "none"}${cov.missing.length ? ` · Not available to PIT: ${cov.missing.join(" · ")}` : ""}`,
      });
  }
  return { module: "PIT Drug Search", title: head.title, subtitle: head.subtitle, scope: head.scope, blocks, fileName: `PIT-${head.title}-${head.scope}` };
}
