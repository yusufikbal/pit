/**
 * Generic entry per country — a PIT estimate, built like the patent library:
 * molecule patent and data protection first.
 *
 *  Molecule patent:  the patent on the active substance (with SPC / CSP where the source counts it).
 *  Data protection:  regulatory data protection of the first authorisation.
 *  Best case:        the later of the two.
 *  Worst case:       the best case, or a later restrictive patent (formulation, combination, use …).
 *                    Patents the library marks as out of scope / not infringed are not restrictive.
 *
 * Paediatric extensions are not added anywhere (US *PED listings and PED exclusivity, Canadian
 * paediatric extension): they are left for a separate review. A year-only patent end counts as 31 December.
 */
import { addMonths } from "../dates";
import type { CanadaRegulatory } from "../canada/register";
import type { EuProtection } from "../ema/medicines";
import type { UsResult } from "../us/orangeBook";
import type { LibraryPatent, LibraryRecord, ProtectionValue } from "./model";
import type { DrugRegionPatents } from "./regions";
import { patentEnd } from "./status";

/** One protection as the sources give it. */
export interface Fact {
  /** "date": runs (or ran) until `date`; "ended": expired / invalid without a date; "none": the source lists none; "unknown": not in the sources. */
  state: "date" | "ended" | "none" | "unknown";
  /** ISO date or a year ("2031"). */
  date: string | null;
  /** Where it comes from, in a few words. */
  source: string;
}

export interface EntryCase {
  /** ISO date or a year; null with `unknown` false means generic entry is open now. */
  date: string | null;
  reason: string;
  unknown?: boolean;
}

export interface EntryRow {
  key: string;
  country: string;
  label: string;
  molecule: Fact;
  dataProtection: Fact;
  best: EntryCase;
  worst: EntryCase;
}

interface Cand {
  date: string;
  reason: string;
}

const sortKey = (d: string) => (/^\d{4}$/.test(d) ? `${d}-12-31` : d);
const latest = <T extends { date: string }>(c: T[]) => c.reduce<T | null>((m, x) => (!m || sortKey(x.date) > sortKey(m.date) ? x : m), null);

const fact = (date: string | null, source: string): Fact => (date ? { state: "date", date, source } : { state: "unknown", date: null, source });
const ended = (source: string): Fact => ({ state: "ended", date: null, source });
const none = (source: string): Fact => ({ state: "none", date: null, source });
const unknown = (source = "Not in the sources"): Fact => ({ state: "unknown", date: null, source });

function libraryFact(v: ProtectionValue, source: string): Fact {
  if (v.kind === "date" && v.date) return { state: "date", date: v.date, source: v.note ? `${source} (${v.note})` : source };
  if (v.kind === "expired") return ended(`${source}: expired`);
  if (v.kind === "invalid") return ended(`${source}: invalid`);
  if (v.kind === "na") return none(`${source}: not applicable`);
  if (v.kind === "other") return unknown(`${source}: ${v.raw}`);
  return unknown();
}

/** Best and worst case from the two facts and the other restrictive patents. */
function decide(molecule: Fact, dp: Fact, others: Cand[], today: string): { best: EntryCase; worst: EntryCase } {
  const facts = [
    { f: molecule, name: "Molecule patent" },
    { f: dp, name: "Data protection" },
  ];
  const running = facts
    .filter((x) => x.f.state === "date" && x.f.date && sortKey(x.f.date) >= today)
    .map((x) => ({ date: x.f.date!, reason: x.name }));
  const b = latest(running);
  const allKnown = facts.every((x) => x.f.state !== "unknown");
  const best: EntryCase = b
    ? { date: b.date, reason: b.reason }
    : allKnown
      ? {
          date: null,
          reason: facts.some((x) => x.f.state === "ended" || x.f.state === "date")
            ? "Molecule patent and data protection have ended"
            : "No molecule patent or data protection on record",
        }
      : { date: null, reason: facts.find((x) => x.f.state === "unknown")!.name + " not in the sources", unknown: true };
  const w = latest(others.filter((c) => sortKey(c.date) >= today));
  const worst: EntryCase =
    w && (best.unknown || !best.date || sortKey(w.date) > sortKey(best.date))
      ? { date: w.date, reason: w.reason }
      : { ...best, reason: best.unknown ? best.reason : "No later restrictive patent" };
  return { best, worst };
}

/** The library note says the patent does not cover the product (out of scope / no infringement). */
const NOT_RESTRICTIVE = /kapsam\s*d[ıi][sş][ıi]|kapsamda\s+de[gğ]il|ihlal\s+yok|ihlal\s+(söz\s+konusu\s+)?de[gğ]il|not\s+infring|non[- ]infring|out\s+of\s+scope|not\s+covered/i;
const INFRINGED = /ihlal\s+var|infring(ed|es)\b(?!.*not)/i;
export function restrictive(p: LibraryPatent): boolean {
  if (p.flag && p.flag !== "revoked-appeal") return false;
  const s = p.subject ?? "";
  return !(NOT_RESTRICTIVE.test(s) && !INFRINGED.test(s));
}

const MOLECULE = /\b(API|molek\w*|molecul\w*|compound\w*|bile[sş]ik\w*|etken\s+madde|active\s+(substance|ingredient)|substance)\b/i;
const valueDate = (v: ProtectionValue) => (v.kind === "date" && v.date ? v.date : null);
const subject = (p: LibraryPatent) => (p.subject ? ` · ${p.subject.replace(/\s*[-–]\s*$/, "").slice(0, 48)}` : "");

/** The library patent on the molecule: by its subject, else the one ending on the molecule-patent date. */
export function moleculePatent(r: LibraryRecord): LibraryPatent | null {
  const bySubject = r.patents.find((p) => p.ep && p.subject && MOLECULE.test(p.subject));
  if (bySubject) return bySubject;
  const d = valueDate(r.eu.molecule) ?? valueDate(r.tr.molecule);
  if (!d) return null;
  return r.patents.find((p) => p.ep && (p.expiry.date === d || p.expiry.eu === d || String(p.expiry.year) === d.slice(0, 4))) ?? null;
}

function libraryOthers(r: LibraryRecord, region: "TR" | "EU", molecule: LibraryPatent | null): Cand[] {
  return r.patents
    .filter((p) => p !== molecule && restrictive(p) && (region === "EU" || p.tr_validity !== "invalid") && p.tr_validity !== "expired")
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
  /** Earliest decentralised / mutual-recognition authorisation (uploaded MRI data), not generic. */
  mriFirst?: { date: string; name: string } | null;
  family?: DrugRegionPatents[] | null;
  canada?: CanadaRegulatory | null;
  us?: UsResult | null;
}

export function genericEntry({ record: r, today, ema, mriFirst, family, canada, us }: EntryInputs): EntryRow[] {
  const rows: EntryRow[] = [];
  const mol = moleculePatent(r);
  const row = (key: string, country: string, label: string, molecule: Fact, dp: Fact, others: Cand[]) =>
    rows.push({ key, country, label, molecule, dataProtection: dp, ...decide(molecule, dp, others, today) });

  // Türkiye — library
  row("TR", "TR", "Türkiye", libraryFact(r.tr.molecule, "Library"), libraryFact(r.tr.dataProtection, "Library"), libraryOthers(r, "TR", mol));

  // Europe — library; without a library date, 8 years from the first EU authorisation (EMA or MRI)
  {
    let dp = libraryFact(r.eu.dataProtection, "Library");
    if (dp.state === "unknown") {
      const firsts = [
        ema?.reference?.authorised ? { date: ema.reference.authorised, name: `EMA: ${ema.reference.name}` } : null,
        mriFirst ? { date: mriFirst.date, name: `MRI: ${mriFirst.name}` } : null,
      ].filter((x): x is { date: string; name: string } => !!x);
      const first = firsts.sort((a, b) => a.date.localeCompare(b.date))[0];
      if (first) dp = fact(addMonths(first.date, 96), `${first.name} + 8 years`);
    }
    row("EU", "EU", "Europe", libraryFact(r.eu.molecule, "Library"), dp, libraryOthers(r, "EU", mol));
  }

  // United States — FDA Orange Book (paediatric listings and PED exclusivity left out)
  if (us && us.products.length) {
    const substance = latest(us.patents.filter((p) => p.substance && p.expires).map((p) => ({ date: p.expires!, n: p.number })));
    const molecule = substance ? fact(substance.date, `Orange Book: US ${substance.n}`) : none("Orange Book: no substance patent listed");
    const nce = latest(us.exclusivities.filter((x) => x.code.split("-")[0] === "NCE").map((x) => ({ date: x.expires })));
    const dp = nce ? fact(nce.date, "Orange Book: NCE exclusivity") : none("Orange Book: no NCE exclusivity listed");
    const others = us.patents
      .filter((p) => !p.substance && p.expires)
      .map((p) => ({ date: p.expires!, reason: `US ${p.number} · ${p.product ? "product" : "use"} patent` }));
    row("US", "US", "United States", molecule, dp, others);
  }

  // Canada — EPO family + Health Canada (CSP counted with its patent; paediatric extension not counted)
  if (family?.length) {
    const molEp = mol?.ep ?? null;
    let molFact: Fact = molEp ? none("No granted Canadian counterpart of the molecule patent") : unknown("Molecule patent not identified");
    const others: Cand[] = [];
    const seen = new Set<string>();
    for (const f of family)
      for (const a of f.canada) {
        if (a.status.code !== "granted" || !a.termEnd || seen.has(a.applicationNumber)) continue;
        seen.add(a.applicationNumber);
        const digits = a.applicationNumber.replace(/\D/g, "");
        const csp = canada?.csp.find((c) => c.row.patent === digits && c.row.status === "Issued" && c.row.ends)?.row;
        const end = csp?.ends && csp.ends > a.termEnd ? csp.ends : a.termEnd;
        const label = `CA ${digits}${csp ? ` + CSP ${csp.csp}` : ""}`;
        if (f.ep === molEp && a.relation === "direct") {
          if (molFact.state !== "date" || sortKey(end) > sortKey(molFact.date!)) molFact = fact(end, label);
        } else others.push({ date: end, reason: label });
      }
    const rowsDp = canada?.dataProtection ?? [];
    const base = latest(rowsDp.map((m) => ({ date: addMonths(m.row.noc, 96), drug: m.row.drug })));
    const dp = !canada ? unknown("Health Canada register not loaded") : base ? fact(base.date, `Health Canada: ${base.drug} + 8 years`) : none("Not in the Register of Innovative Drugs");
    row("CA", "CA", "Canada", molFact, dp, others);
  }

  // Latin America — EPO family, per country; no public data protection register
  if (family?.length) {
    const byCountry = new Map<string, { name: string; molecule: Fact; others: Cand[] }>();
    for (const f of family)
      for (const a of f.latin) {
        if (a.status.code !== "granted" || !a.termEnd) continue;
        const c = byCountry.get(a.country) ?? {
          name: a.countryName,
          molecule: mol?.ep ? none("No granted counterpart of the molecule patent") : unknown("Molecule patent not identified"),
          others: [],
        };
        if (f.ep === mol?.ep && a.relation === "direct") {
          if (c.molecule.state !== "date" || sortKey(a.termEnd) > sortKey(c.molecule.date!)) c.molecule = fact(a.termEnd, a.applicationNumber);
        } else c.others.push({ date: a.termEnd, reason: a.applicationNumber });
        byCountry.set(a.country, c);
      }
    for (const [cc, c] of [...byCountry.entries()].sort((a, b) => a[0].localeCompare(b[0])))
      row(`LA-${cc}`, cc, c.name, c.molecule, none("No public register"), c.others);
  }

  return rows;
}
