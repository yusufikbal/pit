/**
 * Generic entry per country — a PIT estimate.
 *
 *  Best case:  the molecule patent (with SPC / CSP where recorded) and regulatory
 *              protection (data / market protection, exclusivities). The later of them.
 *  Worst case: the best case, and every other restrictive patent listed for the medicine
 *              (formulation, combination, use …). The latest of them. Patents the library
 *              marks as out of scope / not infringed are not restrictive.
 *
 * Dates are as known to PIT; a patent end written as a year only is read as 31 December.
 */
import type { CanadaRegulatory } from "../canada/register";
import type { EuProtection } from "../ema/medicines";
import type { LatinApplication } from "../latin/buildLatin";
import type { UsResult } from "../us/orangeBook";
import { exclusivityLabel } from "../us/orangeBook";
import type { LibraryPatent, LibraryRecord, ProtectionValue } from "./model";
import type { DrugRegionPatents } from "./regions";
import { patentEnd } from "./status";

export interface EntryCase {
  /** ISO date, or a year ("2031"); null when nothing blocks entry any more. */
  date: string | null;
  /** What decides the date, in a few words. */
  reason: string;
  /** No date known from the sources (not the same as "ended"). */
  unknown?: boolean;
}

export interface EntryRow {
  key: string;
  country: string;
  label: string;
  best: EntryCase;
  worst: EntryCase;
}

interface Cand {
  date: string;
  reason: string;
}

const sortKey = (d: string) => (/^\d{4}$/.test(d) ? `${d}-12-31` : d);
const latest = (c: Cand[]) => c.reduce<Cand | null>((m, x) => (!m || sortKey(x.date) > sortKey(m.date) ? x : m), null);

/** `ended`: the sources say the molecule patent / regulatory protection ended (no date needed). */
function decide(best: Cand[], others: Cand[], today: string, ended = false): { best: EntryCase; worst: EntryCase } {
  const b = latest(best.filter((c) => sortKey(c.date) >= today));
  const w = latest([...best, ...others].filter((c) => sortKey(c.date) >= today));
  const bestCase: EntryCase = b
    ? { date: b.date, reason: b.reason }
    : best.length || ended
      ? { date: null, reason: "Molecule patent and regulatory protection have ended" }
      : { date: null, reason: "No date in the sources", unknown: true };
  const worstCase: EntryCase =
    w && (!b || sortKey(w.date) > sortKey(b.date))
      ? { date: w.date, reason: w.reason }
      : { ...bestCase, reason: bestCase.unknown ? bestCase.reason : "No later restrictive patent" };
  return { best: bestCase, worst: worstCase };
}

const valueDate = (v: ProtectionValue) => (v.kind === "date" && v.date ? v.date : null);
const isOver = (v: ProtectionValue) => v.kind === "expired" || v.kind === "invalid" || v.kind === "na";
/** The library note says the patent does not cover the product (out of scope / no infringement). */
const NOT_RESTRICTIVE = /kapsam\s*d[ıi][sş][ıi]|kapsamda\s+de[gğ]il|ihlal\s+yok|ihlal\s+(söz\s+konusu\s+)?de[gğ]il|not\s+infring|non[- ]infring|out\s+of\s+scope|not\s+covered/i;
const INFRINGED = /ihlal\s+var|infring(ed|es)\b(?!.*not)/i;
export function restrictive(p: LibraryPatent): boolean {
  if (p.flag && p.flag !== "revoked-appeal") return false;
  const s = p.subject ?? "";
  return !(NOT_RESTRICTIVE.test(s) && !INFRINGED.test(s));
}
const MOLECULE = /\b(API|molek\w*|molecul\w*|compound\w*|bile[sş]ik\w*|etken\s+madde|active\s+(substance|ingredient)|substance)\b/i;
const subject = (p: LibraryPatent) => (p.subject ? ` · ${p.subject.replace(/\s*[-–]\s*$/, "").slice(0, 48)}` : "");

/** The library patent that covers the molecule: by its subject, else the one ending on the molecule-patent date. */
export function moleculePatent(r: LibraryRecord): LibraryPatent | null {
  const bySubject = r.patents.find((p) => p.ep && p.subject && MOLECULE.test(p.subject));
  if (bySubject) return bySubject;
  const d = valueDate(r.eu.molecule) ?? valueDate(r.tr.molecule);
  if (!d) return null;
  return r.patents.find((p) => p.ep && (p.expiry.date === d || p.expiry.eu === d || String(p.expiry.year) === d.slice(0, 4))) ?? null;
}

function patentCands(r: LibraryRecord, region: "TR" | "EU", molecule: LibraryPatent | null): Cand[] {
  return r.patents
    .filter((p) => p !== molecule && restrictive(p) && (region === "EU" || p.tr_validity === "validated" || p.tr_validity === "possibly" || p.tr_validity === "unknown"))
    .map((p) => {
      const end = patentEnd(p, region);
      const date = end && /^\d{4}(-\d{2}-\d{2})?$/.test(end) ? end : end ? /\d{4}/.exec(end)?.[0] : null;
      const tag =
        p.flag === "revoked-appeal"
          ? " (revoked, under appeal)"
          : region === "TR" && p.tr_validity === "possibly"
            ? " (may be validated)"
            : region === "TR" && p.tr_validity === "unknown"
              ? " (TR status not stated)"
              : "";
      return date ? { date, reason: `${p.ep ?? p.tr ?? p.wo}${subject(p)}${tag}` } : null;
    })
    .filter((c): c is Cand => !!c);
}

export interface EntryInputs {
  record: LibraryRecord;
  today: string;
  ema?: EuProtection | null;
  family?: DrugRegionPatents[] | null;
  canada?: CanadaRegulatory | null;
  us?: UsResult | null;
}

export function genericEntry({ record: r, today, ema, family, canada, us }: EntryInputs): EntryRow[] {
  const rows: EntryRow[] = [];
  const mol = moleculePatent(r);

  // Türkiye — library
  {
    const best: Cand[] = [];
    const m = valueDate(r.tr.molecule);
    if (m) best.push({ date: m, reason: `Molecule patent${mol?.ep ? ` ${mol.ep}` : ""}` });
    const dp = valueDate(r.tr.dataProtection);
    if (dp) best.push({ date: dp, reason: "Data protection" });
    rows.push({ key: "TR", country: "TR", label: "Türkiye", ...decide(best, patentCands(r, "TR", mol), today, isOver(r.tr.molecule) || isOver(r.tr.dataProtection)) });
  }

  // Europe — library + EMA
  {
    const best: Cand[] = [];
    const m = valueDate(r.eu.molecule);
    if (m) best.push({ date: m, reason: `Molecule patent${mol?.ep ? ` ${mol.ep}` : ""}${r.eu.molecule.note ? ` (${r.eu.molecule.note})` : ""}` });
    if (ema?.marketProtectionEnd) best.push({ date: ema.marketProtectionEnd, reason: `Market protection · ${ema.reference?.name ?? "EMA"} + 10 years` });
    else {
      const dp = valueDate(r.eu.dataProtection);
      if (dp) best.push({ date: dp, reason: "Data protection" });
    }
    for (const o of ema?.orphan ?? []) best.push({ date: o.end, reason: `Orphan exclusivity · ${o.medicine.name}` });
    rows.push({
      key: "EU",
      country: "EU",
      label: "Europe",
      ...decide(best, patentCands(r, "EU", mol), today, isOver(r.eu.molecule) || isOver(r.eu.dataProtection) || !!ema?.reference),
    });
  }

  // United States — FDA Orange Book
  if (us && us.products.length) {
    const best: Cand[] = [];
    const others: Cand[] = [];
    for (const p of us.patents) {
      const date = p.ped ?? p.expires;
      if (!date) continue;
      const kind = p.substance ? "Molecule patent" : p.product ? "Product patent" : "Use patent";
      (p.substance ? best : others).push({ date, reason: `${kind} US ${p.number}${p.ped ? " + paediatric" : ""}` });
    }
    for (const x of us.exclusivities) {
      const base = x.code.split("-")[0];
      (["NCE", "ODE", "PED"].includes(base) ? best : others).push({ date: x.expires, reason: `${exclusivityLabel(x.code)} exclusivity` });
    }
    rows.push({ key: "US", country: "US", label: "United States", ...decide(best, others, today) });
  }

  // Canada — EPO family + Health Canada
  // Shown once the patent families are in: without them the Canadian patents are not known.
  if (family?.length) {
    const best: Cand[] = [];
    const others: Cand[] = [];
    const molEp = mol?.ep ?? null;
    const seen = new Set<string>();
    for (const f of family ?? []) {
      for (const a of f.canada) {
        if (a.status.code !== "granted" || !a.termEnd || seen.has(a.applicationNumber)) continue;
        seen.add(a.applicationNumber);
        const digits = a.applicationNumber.replace(/\D/g, "");
        const isMol = f.ep === molEp && a.relation === "direct";
        (isMol ? best : others).push({ date: a.termEnd, reason: `${isMol ? "Molecule patent" : "Patent"} CA ${digits}` });
        for (const c of canada?.csp ?? [])
          if (c.row.patent === digits && c.row.status === "Issued" && c.row.ends)
            (isMol ? best : others).push({ date: c.row.ends, reason: `CSP ${c.row.csp} on CA ${digits}` });
      }
    }
    const dp = canada?.dataProtection.map((m) => m.row).sort((a, b) => a.ends.localeCompare(b.ends)).at(-1);
    if (dp) best.push({ date: dp.ends, reason: `Data protection · ${dp.drug}` });
    rows.push({ key: "CA", country: "CA", label: "Canada", ...decide(best, others, today, true) });
  }

  // Latin America — EPO family, per country (no public data protection register)
  if (family?.length) {
    const byCountry = new Map<string, { name: string; best: Cand[]; others: Cand[] }>();
    for (const f of family)
      for (const a of f.latin as LatinApplication[]) {
        if (a.status.code !== "granted" || !a.termEnd) continue;
        const c = byCountry.get(a.country) ?? { name: a.countryName, best: [], others: [] };
        const isMol = f.ep === mol?.ep && a.relation === "direct";
        (isMol ? c.best : c.others).push({ date: a.termEnd, reason: `${isMol ? "Molecule patent" : "Patent"} ${a.applicationNumber}` });
        // Without the molecule patent's counterpart, the best case is not known for this country.
        byCountry.set(a.country, c);
      }
    for (const [cc, c] of [...byCountry.entries()].sort((a, b) => a[0].localeCompare(b[0])))
      rows.push({ key: `LA-${cc}`, country: cc, label: c.name, ...decide(c.best, c.others, today) });
  }

  return rows;
}
