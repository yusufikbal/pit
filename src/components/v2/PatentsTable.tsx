"use client";

import { useMemo, useState } from "react";
import type { ListedPatent } from "@/lib/canada/patentRegister";
import { formatDate } from "@/lib/dates";
import { exactEnd, restrictive } from "@/lib/library/entry";
import type { LibraryPatent } from "@/lib/library/model";
import { PATENT_TYPE_LABEL, type PatentTypeInfo } from "@/lib/library/patentType";
import { patentEnd, patentTrLabel } from "@/lib/library/status";
import type { UsResult } from "@/lib/us/orangeBook";
import { EvidenceDrawer } from "./CountryOverview";

type Assessment = "Molecule" | "Restrictive" | "Not restrictive" | "Expired" | "Review required" | "Listed for the product";
interface Row {
  key: string;
  number: string;
  country: string;
  subject: string;
  status: string;
  expiry: string | null;
  assessment: Assessment;
  source: string;
  evidence: [string, string][];
}
type Filter = "relevant" | "all" | "expired" | "not-restrictive" | "unverified";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "relevant", label: "Relevant" },
  { key: "unverified", label: "Review required" },
  { key: "not-restrictive", label: "Not restrictive" },
  { key: "expired", label: "Expired" },
  { key: "all", label: "All" },
];
const ASSESS_TONE: Record<Assessment, string> = {
  Molecule: "text-orange-text font-medium",
  Restrictive: "text-[#A12F2F]",
  "Not restrictive": "text-mute",
  Expired: "text-mute",
  "Review required": "text-[#8a5a00]",
  "Listed for the product": "text-ink",
};
const endKey = (d: string | null) => (!d ? "9999" : /^\d{4}$/.test(d) ? `${d}-12-31` : d);

/**
 * Patents: one consolidated table — the library's patents (with what claim 1 protects), and the
 * official listings for the product's dosage form (FDA Orange Book, Health Canada Patent Register).
 * Details per patent in the evidence drawer.
 */
export function PatentsTable({
  library,
  molecule,
  types,
  us,
  hc,
  filings,
  today,
}: {
  library: LibraryPatent[];
  molecule: LibraryPatent | null;
  types: PatentTypeInfo[] | null;
  us: UsResult | null;
  hc: ListedPatent[] | null;
  filings: Map<string, string>;
  today: string;
}) {
  const [filter, setFilter] = useState<Filter>("relevant");
  const [open, setOpen] = useState<Row | null>(null);
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const typeOf = (ep: string | null) => (ep ? types?.find((t) => t.ep.replace(/[A-Z]\d?$/, "") === ep.replace(/[A-Z]\d?$/, "")) : undefined);
    for (const [i, p] of library.entries()) {
      const t = typeOf(p.ep);
      const raw = patentEnd(p, "EU");
      const end = exactEnd(raw && /^\d{4}(-\d{2}-\d{2})?$/.test(raw) ? raw : raw ? (/\d{4}/.exec(raw)?.[0] ?? null) : null, p, filings).end;
      const ended = (!!p.flag && p.flag !== "revoked-appeal") || (!!end && endKey(end) < today);
      const assessment: Assessment =
        p === molecule ? "Molecule" : ended ? "Expired" : !t || t.type === "unknown" || t.type === "other" ? (restrictive(p) ? "Restrictive" : "Not restrictive") : restrictive(p) ? "Restrictive" : "Not restrictive";
      out.push({
        key: `lib-${i}`,
        number: p.ep ?? p.wo ?? p.tr ?? "—",
        country: p.ep ? "EP" : p.wo ? "WO" : "TR",
        subject: t && t.type !== "unknown" ? PATENT_TYPE_LABEL[t.type] : (p.subject?.slice(0, 40) ?? "—"),
        status: p.flag ? p.flag.replace("-", ", ") : patentTrLabel(p),
        expiry: end,
        assessment: assessment === "Restrictive" && t?.type === "unknown" ? "Review required" : assessment,
        source: "Patent library",
        evidence: [
          ["Library note", (p.lines ?? [p.line]).join("\n")],
          ["Claim 1 (EPO full text)", t?.claim ? `${PATENT_TYPE_LABEL[t.type]} — “${t.claim}”${t.basis ? ` (${t.basis})` : ""}` : (t?.note ?? "Not read")],
          ["Türkiye", patentTrLabel(p)],
          ["End", end ? (/^\d{4}$/.test(end) ? end : formatDate(end)) : "Not stated"],
        ],
      });
    }
    for (const p of us?.patents ?? []) {
      const ended = !!p.expires && p.expires < today;
      out.push({
        key: `us-${p.number}`,
        number: `US${p.number}`,
        country: "US",
        subject: p.substance ? "Substance" : p.product ? "Product" : "Method of use",
        status: "Listed (Orange Book)",
        expiry: p.expires,
        assessment: ended ? "Expired" : "Listed for the product",
        source: "FDA Orange Book",
        evidence: [
          ["Listing", `${p.substance ? "Drug substance" : ""}${p.product ? " · drug product" : ""}${p.uses.length ? ` · use codes ${p.uses.join(", ")}` : ""}`],
          ["Expiry (Orange Book)", p.expires ? formatDate(p.expires) : "Not given"],
          ["Note", "Listed by the NDA holder for a product of this dosage form; listing is not an infringement assessment."],
        ],
      });
    }
    for (const p of hc ?? []) {
      const ended = !!p.expires && p.expires < today;
      out.push({
        key: `ca-${p.patent}`,
        number: `CA${p.patent}`,
        country: "CA",
        subject: p.category ?? "Listed",
        status: "Listed (Patent Register)",
        expiry: p.expires,
        assessment: ended ? "Expired" : "Listed for the product",
        source: "Health Canada Patent Register",
        evidence: [
          ["Products", p.brands.join(", ") || "—"],
          ["Filed · granted", `${p.filed ? formatDate(p.filed) : "—"} · ${p.granted ? formatDate(p.granted) : "—"}`],
          ["Expiry", p.expires ? formatDate(p.expires) : "Not given"],
        ],
      });
    }
    return out.sort((a, b) => (a.assessment === "Molecule" ? -1 : b.assessment === "Molecule" ? 1 : endKey(b.expiry).localeCompare(endKey(a.expiry))));
  }, [library, molecule, types, us, hc, filings, today]);

  const shown = rows.filter((r) =>
    filter === "all"
      ? true
      : filter === "expired"
        ? r.assessment === "Expired"
        : filter === "not-restrictive"
          ? r.assessment === "Not restrictive"
          : filter === "unverified"
            ? r.assessment === "Review required"
            : r.assessment === "Molecule" || r.assessment === "Restrictive" || r.assessment === "Review required" || r.assessment === "Listed for the product",
  );

  return (
    <section aria-label="Patents" className="rounded-[6px] border border-line bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <h2 className="mr-2 text-[15px] font-semibold text-ink">Patents</h2>
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={`h-7 rounded-[4px] border px-2.5 text-[12.5px] font-medium ${filter === f.key ? "border-ink bg-ink text-white" : "border-line text-ink hover:border-ink/40"}`}
          >
            {f.label}
          </button>
        ))}
        <span className="ml-auto text-[12px] text-mute">{shown.length} of {rows.length}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-[13.5px]">
          <thead className="bg-sand text-[11.5px] font-semibold tracking-[0.06em] text-mute uppercase">
            <tr>
              <th className="px-4 py-2">Patent</th>
              <th className="px-3 py-2">Country</th>
              <th className="px-3 py-2">Subject</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Expiry</th>
              <th className="px-3 py-2">Assessment</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.key} className="cursor-pointer border-t border-line hover:bg-sand/60" onClick={() => setOpen(r)}>
                <td className="px-4 py-2 font-medium whitespace-nowrap text-ink">
                  <button type="button" className="text-left hover:underline" onClick={() => setOpen(r)}>
                    {r.number}
                  </button>
                </td>
                <td className="px-3 py-2">{r.country}</td>
                <td className="px-3 py-2">{r.subject}</td>
                <td className="px-3 py-2 text-mute">{r.status}</td>
                <td className="px-3 py-2 tabular">{r.expiry ? (/^\d{4}$/.test(r.expiry) ? r.expiry : formatDate(r.expiry)) : <span className="text-mute">Not stated</span>}</td>
                <td className={`px-3 py-2 ${ASSESS_TONE[r.assessment]}`}>{r.assessment}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="px-4 py-3 text-[13px] text-mute">Nothing in this view.</p>}
      </div>
      {open && (
        <EvidenceDrawer
          drawer={{ title: `${open.number} · ${open.country}`, rows: [["Assessment", open.assessment], ["Source", open.source], ...open.evidence] }}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}

