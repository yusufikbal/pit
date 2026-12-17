/**
 * Library check: the library's dates compared with official data.
 *
 *  - EPO patent families: an EP patent's term is its filing date + 20 years. Türkiye has no SPC,
 *    so the TR molecule-patent date is that term. The EU date is the term, or a later SPC end.
 *  - SPC (Regulation (EC) 469/2009): it ends 15 years after the first marketing authorisation in
 *    the EEA, at most 5 years after the term (plus 6 months for a paediatric extension). There is
 *    no SPC when the authorisation came less than 5 years after filing.
 *  - EU data protection: 8 years from the first EU authorisation (EMA or MRI); an orphan medicine
 *    10 years of market exclusivity from its authorisation.
 *
 * Only contradictions are listed: "error" when the official data rules the library value out,
 * "warning" when it is unlikely (worth a look). Dates are compared exactly: a one-day difference is reported.
 */
import { addMonths, formatDate } from "../dates";
import type { EuProtection } from "../ema/medicines";
import { moleculeInfo, patentTypeMap } from "./entry";
import { countedSpcs, spcEnd } from "../spc/fromLegal";
import { PATENT_TYPE_LABEL, type PatentTypeInfo } from "./patentType";
import type { LibraryPatent, LibraryRecord, ProtectionValue } from "./model";
import type { DrugRegionPatents } from "./regions";

export type IssueSeverity = "error" | "warning";

export interface LibraryIssue {
  severity: IssueSeverity;
  region: "TR" | "EU" | null;
  /** What was checked, e.g. "Molecule patent", "Data protection", "EP2376080B1". */
  field: string;
  /** The library value as written. */
  library: string;
  /** What the official data gives. */
  official: string;
  /** Why it does not match, in one sentence. */
  message: string;
  source: string;
}

export interface RecordCheck {
  id: string;
  title: string;
  row: number;
  issues: LibraryIssue[];
  /** Patents that could not be checked (EPO not reachable), with the reason. */
  unchecked: string[];
  at: string;
}

export interface CheckInputs {
  record: LibraryRecord;
  today: string;
  family: DrugRegionPatents[] | null;
  ema: EuProtection | null;
  /** Earliest decentralised / mutual-recognition authorisation (uploaded MRI data), not generic. */
  mriFirst: { date: string; name: string } | null;
  /** Molecule patent identified by PIT when the library names none. */
  foundMolecule?: string | null;
  /** What each EP patent protects, read from its first claim (EPO full text). */
  types?: PatentTypeInfo[] | null;
}

/** The answer drug-regions gives for an EP number the EPO has no family for. */
export const EPO_NOT_FOUND = "No family data at the EPO.";

const DAY = 86_400_000;
/** Differences of up to one week are not reported (owner's decision, 15.12.2026). */
const TOLERANCE = 7;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const near = (a: string, b: string) => Math.abs(days(a, b)) <= TOLERANCE;
const year = (d: string) => d.slice(0, 4);
const epKey = (ep: string) => ep.replace(/[A-Z]\d?$/, "");
const valueDate = (v: ProtectionValue) => (v.kind === "date" && v.date ? v.date : null);
const shown = (v: ProtectionValue) => (v.kind === "date" && v.date ? `${formatDate(v.date)}${v.note ? ` (${v.note})` : ""}` : v.raw || "—");
const gap = (a: string, b: string) => {
  const d = Math.abs(days(a, b));
  return d >= 330 ? `${Math.round(d / 36.5) / 10} years` : `${d} ${d === 1 ? "day" : "days"}`;
};

/** First marketing authorisation in the EU (EMA or MRI), not generic. */
export function firstEuAuthorisation(ema: EuProtection | null, mriFirst: { date: string; name: string } | null): { date: string; name: string } | null {
  const list = [
    ema?.reference?.authorised ? { date: ema.reference.authorised, name: `EMA: ${ema.reference.name}` } : null,
    mriFirst ? { date: mriFirst.date, name: `MRI: ${mriFirst.name}` } : null,
  ].filter((x): x is { date: string; name: string } => !!x);
  return list.sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
}

export { spcEnd } from "../spc/fromLegal";

interface Patent {
  ep: string;
  filing: string;
  term: string;
  spcCountries: string[];
  /** "SPC granted in …; applied for in … (counted as granted)" — empty when none. */
  spcText: string;
}

function patentData(ep: string | null, family: DrugRegionPatents[] | null): Patent | null {
  if (!ep) return null;
  const f = family?.find((x) => epKey(x.ep) === epKey(ep));
  if (!f?.epFiling) return null;
  const spc = countedSpcs(f.spc);
  return { ep, filing: f.epFiling, term: addMonths(f.epFiling, 240), spcCountries: spc.countries, spcText: spc.text };
}

/** Library patents whose number the EPO does not know, and those that could not be looked up. */
function lookups(r: LibraryRecord, family: DrugRegionPatents[] | null) {
  const notFound: string[] = [];
  const unchecked: string[] = [];
  for (const f of family ?? []) {
    if (!f.error) continue;
    if (f.error === EPO_NOT_FOUND) notFound.push(f.ep);
    else unchecked.push(`${f.ep}: ${f.error}`);
  }
  const asked = new Set((family ?? []).map((f) => epKey(f.ep)));
  for (const p of r.patents) if (p.ep && family && !asked.has(epKey(p.ep))) unchecked.push(`${p.ep}: not looked up`);
  return { notFound, unchecked };
}

/** The patent end written in the library notes: date, or year. */
function writtenEnd(p: LibraryPatent, region: "TR" | "EU" | null): string | null {
  const regional = region === "TR" ? p.expiry.tr : region === "EU" ? p.expiry.eu : null;
  if (regional) {
    const d = /(\d{1,2})[./](\d{1,2})[./](\d{4})/.exec(regional);
    if (d) return `${d[3]}-${d[2].padStart(2, "0")}-${d[1].padStart(2, "0")}`;
    const y = /\b(19|20)\d{2}\b/.exec(regional)?.[0];
    if (y) return y;
  }
  if (p.expiry.date) return p.expiry.date;
  return p.expiry.year ? String(p.expiry.year) : null;
}

/** A written end compared with the term (and the SPC limit when an SPC is allowed). */
function compareEnd(written: string, pat: Patent, spcAllowed: boolean): { severity: IssueSeverity; message: string } | null {
  const yearOnly = /^\d{4}$/.test(written);
  const max = addMonths(pat.term, 66);
  if (yearOnly) {
    if (written === year(pat.term)) return null;
    if (written < year(pat.term)) return { severity: "error", message: `Ends before the patent term (filing ${formatDate(pat.filing)} + 20 years).` };
    if (!spcAllowed) return { severity: "error", message: `Ends after the patent term (filing ${formatDate(pat.filing)} + 20 years) with no SPC noted.` };
    if (written > year(max)) return { severity: "error", message: "Ends after the longest possible SPC (term + 5 years + 6 months paediatric)." };
    return null;
  }
  if (near(written, pat.term)) return null;
  if (written < pat.term)
    return {
      severity: year(written) === year(pat.term) ? "warning" : "error",
      message: `Ends ${gap(written, pat.term)} before the patent term (filing ${formatDate(pat.filing)} + 20 years).`,
    };
  if (!spcAllowed)
    return {
      severity: year(written) === year(pat.term) ? "warning" : "error",
      message: `Ends ${gap(pat.term, written)} after the patent term (filing ${formatDate(pat.filing)} + 20 years) with no SPC noted.`,
    };
  if (written > max && !near(written, max)) return { severity: "error", message: "Ends after the longest possible SPC (term + 5 years + 6 months paediatric)." };
  return null;
}

const UNUSABLE_FLAGS = new Set(["revoked", "withdrawn", "invalid", "expired"]);

export function checkRecord({ record: r, today, family, ema, mriFirst, foundMolecule, types }: CheckInputs): RecordCheck {
  const issues: LibraryIssue[] = [];
  const add = (i: LibraryIssue) => issues.push(i);
  const { notFound, unchecked } = lookups(r, family);

  // 1. Patent numbers the EPO does not know: a typo in the library.
  for (const ep of notFound)
    add({ severity: "error", region: null, field: ep, library: ep, official: "Not found at the EPO", message: "The EPO has no patent family for this number. Check the number in the library.", source: "EPO OPS" });

  // 2. Molecule patent: the one whose first claim is the compound.
  const typeList = types ?? [];
  const info = moleculeInfo(r, types ? patentTypeMap(types) : undefined);
  const claimOf = (ep: string | null | undefined) => (ep ? typeList.find((t) => t.ep.replace(/[A-Z]\d?$/, "") === ep.replace(/[A-Z]\d?$/, "")) : undefined);
  if (info.rejected?.patent.ep) {
    const bad = claimOf(info.rejected.patent.ep);
    const good = info.patent?.ep ? claimOf(info.patent.ep) : undefined;
    add({
      severity: "error",
      region: null,
      field: info.kind === "combination" ? "Combination patent" : "Molecule patent",
      library: `${info.rejected.patent.ep} named as molecule patent${info.rejected.patent.subject ? ` (“${info.rejected.patent.subject.slice(0, 40)}”)` : ""}`,
      official: `${PATENT_TYPE_LABEL[info.rejected.type]} patent. Claim 1 (${bad?.publication ?? info.rejected.patent.ep}): “${bad?.claim ?? ""}”`,
      message: `The library names ${info.rejected.patent.ep} as the molecule patent, but its first claim is a ${PATENT_TYPE_LABEL[info.rejected.type].toLowerCase()}, not the compound. ${
        info.patent?.ep
          ? `The compound is claimed by ${info.patent.ep}${good?.claim ? ` (claim 1: “${good.claim.slice(0, 90)}”)` : ""}.`
          : "No other patent in the library claims the compound."
      }`,
      source: "EPO full text (claims)",
    });
  }
  const molLib = info.patent;
  const molEp = molLib?.ep ?? (info.kind === "molecule" ? (foundMolecule ?? null) : null);
  const mol = molLib && molLib.flag && UNUSABLE_FLAGS.has(molLib.flag) ? null : patentData(molEp, family);
  const molField = info.kind === "combination" ? "Combination patent" : "Molecule patent";
  const molRef = mol ? `${mol.ep}${!molLib ? " (identified by PIT)" : info.source === "library" ? "" : " (matched by PIT)"}` : "";
  const firstAuth = firstEuAuthorisation(ema, mriFirst);
  const trDate = valueDate(r.tr.molecule);
  const euDate = valueDate(r.eu.molecule);

  // Türkiye has no SPC: the EU date is never earlier than the TR date.
  if (trDate && euDate && trDate > euDate && !near(trDate, euDate))
    add({
      severity: "error",
      region: "TR",
      field: molField,
      library: `TR ${shown(r.tr.molecule)} · EU ${shown(r.eu.molecule)}`,
      official: "EU date ≥ TR date",
      message: "The TR date is later than the EU date. Türkiye has no SPC, so the EU date is the same or later.",
      source: "Library (internal check)",
    });

  if (mol) {
    const termText = `${formatDate(mol.term)} (${mol.ep} filed ${formatDate(mol.filing)} + 20 years)`;
    // Türkiye: the term itself.
    if (trDate && !near(trDate, mol.term))
      add({
        severity: year(trDate) === year(mol.term) ? "warning" : "error",
        region: "TR",
        field: molField,
        library: shown(r.tr.molecule),
        official: termText,
        message: `The TR date differs from the patent term by ${gap(trDate, mol.term)}. Türkiye has no SPC.`,
        source: `EPO family · ${molRef}`,
      });
    else if ((r.tr.molecule.kind === "expired" || r.tr.molecule.kind === "invalid") && mol.term > today)
      add({
        severity: "warning",
        region: "TR",
        field: molField,
        library: shown(r.tr.molecule),
        official: termText,
        message: "The library says expired, but the patent term has not ended. Check whether the patent lapsed or was revoked.",
        source: `EPO family · ${molRef}`,
      });

    // Europe: the term, or an SPC end.
    if (euDate) {
      const spcText = mol.spcText ? ` ${mol.spcText}.` : "";
      const expected = firstAuth && info.kind === "molecule" ? spcEnd(mol.filing, firstAuth.date) : null;
      const expectedText = expected
        ? expected === mol.term
          ? `${termText}; no SPC: first EU authorisation ${formatDate(firstAuth!.date)} is less than 5 years after filing`
          : `${formatDate(expected)} (SPC: first EU authorisation ${formatDate(firstAuth!.date)} + 15 years, at most term + 5 years)`
        : termText;
      const max = addMonths(mol.term, 66);
      let issue: Pick<LibraryIssue, "severity" | "message"> | null = null;
      if (euDate < mol.term && !near(euDate, mol.term))
        issue = { severity: year(euDate) === year(mol.term) ? "warning" : "error", message: `The EU date is ${gap(euDate, mol.term)} before the patent term.` };
      else if (euDate > max && !near(euDate, max))
        issue = { severity: "error", message: "The EU date is later than any SPC allows (term + 5 years + 6 months paediatric)." };
      else if (expected) {
        const paediatric = addMonths(expected, 6);
        if (near(euDate, expected) || (expected > mol.term && near(euDate, paediatric))) issue = null;
        else if (expected === mol.term)
          issue = { severity: year(euDate) === year(mol.term) ? "warning" : "error", message: `No SPC is possible, so the EU date should be the patent term.${spcText}` };
        else if (euDate > paediatric)
          issue = { severity: "error", message: `An SPC cannot run past ${formatDate(expected)} (${formatDate(paediatric)} with a paediatric extension).` };
        else if (near(euDate, mol.term))
          issue = mol.spcCountries.length
            ? { severity: "error", message: `The library gives the patent term, but an SPC is on record (an application counts as granted): the EU date should be ${formatDate(expected)}.${spcText}` }
            : { severity: "warning", message: `The library gives the patent term; an SPC can run until ${formatDate(expected)} (none on record in the EPO data).` };
        else issue = { severity: year(euDate) === year(expected) ? "warning" : "error", message: `The EU date differs by ${gap(euDate, expected)} from the SPC end calculated by PIT.${spcText}` };
      }
      if (issue)
        add({
          ...issue,
          region: "EU",
          field: molField,
          library: shown(r.eu.molecule),
          official: expectedText,
          source: `EPO family · ${molRef}${firstAuth && expected ? ` · ${firstAuth.name}` : ""}`,
        });
    } else if ((r.eu.molecule.kind === "expired" || r.eu.molecule.kind === "invalid") && mol.term > today)
      add({
        severity: "warning",
        region: "EU",
        field: molField,
        library: shown(r.eu.molecule),
        official: termText,
        message: "The library says expired, but the patent term has not ended. Check whether the patent lapsed or was revoked.",
        source: `EPO family · ${molRef}`,
      });
  }

  // 3. EU data protection: 8 years from the first EU authorisation. Orphan market exclusivity is a
  // separate protection (case 11): compared only when the library marks its value as orphan.
  const orphan = (ema?.orphan ?? []).map((o) => ({ date: o.end, name: o.medicine.name, from: o.medicine.authorised })).sort((a, b) => b.date.localeCompare(a.date))[0];
  const libIsOrphan = /orphan|yetim/i.test(r.eu.dataProtection.note ?? "") || /orphan|yetim/i.test(r.eu.dataProtection.raw ?? "");
  const dp = orphan && libIsOrphan
    ? { date: orphan.date, text: `${formatDate(orphan.date)} (orphan medicine ${orphan.name}${orphan.from ? ` ${formatDate(orphan.from)}` : ""} + 10 years)`, source: "EMA medicines data (orphan)" }
    : firstAuth
      ? { date: addMonths(firstAuth.date, 96), text: `${formatDate(addMonths(firstAuth.date, 96))} (${firstAuth.name} ${formatDate(firstAuth.date)} + 8 years)`, source: firstAuth.name.startsWith("MRI") ? "Uploaded MRI exports" : "EMA medicines data" }
      : null;
  const libDp = valueDate(r.eu.dataProtection);
  if (dp && libDp && !near(libDp, dp.date))
    add({
      severity: Math.abs(days(libDp, dp.date)) >= 330 ? "error" : "warning",
      region: "EU",
      field: "Data protection",
      library: shown(r.eu.dataProtection),
      official: dp.text,
      message: `The library date differs by ${gap(libDp, dp.date)} from the calculated end.`,
      source: dp.source,
    });
  else if (!dp && libDp && libDp > today && ema?.relying?.length) {
    const h = ema.relying[0];
    add({
      severity: "error",
      region: "EU",
      field: "Data protection",
      library: shown(r.eu.dataProtection),
      official: "Expired (no data protection from this medicine)",
      message: `${h.medicine.name} is a ${h.kind} medicine (EPAR${h.reference ? `; reference medicine ${h.reference}` : ""}): it starts no data protection of its own, and the reference medicine's data exclusivity had ended before its application.`,
      source: `EMA EPAR · ${h.medicine.name}`,
    });
  } else if (dp && !libDp && ["expired", "na", "invalid"].includes(r.eu.dataProtection.kind) && dp.date > today)
    add({
      severity: "warning",
      region: "EU",
      field: "Data protection",
      library: shown(r.eu.dataProtection),
      official: dp.text,
      message: "The library says it has ended or does not apply, but the calculated data protection still runs.",
      source: dp.source,
    });

  // 4. Every other patent end written in the notes, against its term.
  for (const p of r.patents) {
    if (!p.ep || (p.flag && UNUSABLE_FLAGS.has(p.flag))) continue;
    const pat = patentData(p.ep, family);
    if (!pat) continue;
    // Separate TR / EU ends are checked one by one; the general end counts for Europe.
    const regions: ("TR" | "EU" | null)[] = p.expiry.tr ? ["TR", "EU"] : p.expiry.eu ? ["EU"] : [null];
    const trWritten = p.expiry.tr ? writtenEnd(p, "TR") : null;
    for (const region of regions) {
      const written = writtenEnd(p, region);
      if (!written || (region === "EU" && written === trWritten)) continue;
      // SPC noted, or separate TR / EU ends with a later EU one (the EU end includes an SPC).
      const splitLater = !!p.expiry.tr && !!p.expiry.eu && (/\d{4}/.exec(p.expiry.eu)?.[0] ?? "") > (/\d{4}/.exec(p.expiry.tr)?.[0] ?? "");
      const spcAllowed = region !== "TR" && (p.expiry.spc || /\bspc\b/i.test(p.line) || splitLater);
      const c = compareEnd(written, pat, spcAllowed);
      if (!c) continue;
      add({
        ...c,
        region,
        field: p.ep,
        library: `${/^\d{4}$/.test(written) ? written : formatDate(written)}${p.subject ? ` · ${p.subject.slice(0, 40)}` : ""}`,
        official: `${formatDate(pat.term)} (filed ${formatDate(pat.filing)} + 20 years)${pat.spcCountries.length ? ` · ${pat.spcText.startsWith("SPC applied") ? "SPC applied for" : "SPC"} in ${pat.spcCountries.length === 1 ? "1 country" : `${pat.spcCountries.length} countries`}` : ""}`,
        source: "EPO family",
      });
    }
  }

  issues.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1));
  return { id: r.id, title: r.title, row: r.row, issues, unchecked, at: new Date().toISOString() };
}
