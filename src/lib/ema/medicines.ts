/**
 * EMA "Medicines" data (centrally authorised medicines), from the EMA report
 * https://www.ema.europa.eu/en/documents/report/medicines-output-medicines-report_en.xlsx
 * (sheet "Medicine": a header row with "Name of medicine", one row per medicine).
 *
 * EU regulatory data protection (Directive 2001/83/EC Art. 10(1), Regulation
 * 726/2004 Art. 14(11)) runs from the first EU marketing authorisation of the
 * reference medicine: 8 years data exclusivity, market protection until 10 years,
 * + 1 year for a significant new indication in the first 8 years. Orphan market
 * exclusivity (Regulation 141/2000 Art. 8): 10 years from the orphan
 * authorisation, per orphan indication.
 *
 * The EMA file covers centrally authorised medicines only; an earlier national
 * authorisation of the same substance (global marketing authorisation) is not in
 * it, so the dates are a calculation, labelled as such.
 */
import { addMonths } from "../dates";
import { sameIngredient } from "../library/search";
import { fold, parseDmy } from "../library/parse";
import type { CellValue } from "../library/xlsx";

export const EMA_MEDICINES_URL = "https://www.ema.europa.eu/en/documents/report/medicines-output-medicines-report_en.xlsx";

export interface EmaMedicine {
  name: string;
  /** INN / common names, one per active substance. */
  inn: string[];
  status: string;
  generic: boolean;
  biosimilar: boolean;
  orphan: boolean;
  /** First marketing authorisation date (ISO). */
  authorised: string | null;
  /** Withdrawal / expiry / revocation / lapse of the marketing authorisation (ISO). */
  ended: string | null;
  holder: string | null;
  url: string | null;
}

export interface EmaData {
  /** "Output automatically generated … 08/12/2026 - 06:00" → generation time as written. */
  generated: string | null;
  medicines: EmaMedicine[];
}

const text = (v: CellValue | undefined) => (v === null || v === undefined ? "" : String(v).trim());

export function parseEmaRows(rows: CellValue[][]): EmaData {
  const headerIdx = rows.findIndex((r) => r.some((c) => fold(text(c)) === "name of medicine"));
  if (headerIdx < 0) throw new Error("The EMA medicines file has no header row.");
  const header = rows[headerIdx].map((c) => fold(text(c)));
  const col = (name: string) => header.findIndex((h) => h === name);
  const c = {
    category: col("category"),
    name: col("name of medicine"),
    status: col("medicine status"),
    inn: col("international non-proprietary name (inn) / common name"),
    substance: col("active substance"),
    generic: col("generic"),
    biosimilar: col("biosimilar"),
    orphan: col("orphan medicine"),
    holder: col("marketing authorisation developer / applicant / holder"),
    authorised: col("marketing authorisation date"),
    ended: header.findIndex((h) => h.startsWith("withdrawal / expiry / revocation / lapse")),
    url: col("medicine url"),
  };
  if (c.name < 0 || c.authorised < 0 || (c.inn < 0 && c.substance < 0)) throw new Error("The EMA medicines file has an unexpected layout.");
  const yes = (v: CellValue | undefined) => /^yes$/i.test(text(v));
  const date = (v: CellValue | undefined) => parseDmy(text(v));
  const generated = rows.slice(0, headerIdx).flat().map(text).find((t) => /\d{2}\/\d{2}\/\d{4}/.test(t)) ?? null;

  const medicines: EmaMedicine[] = [];
  for (const r of rows.slice(headerIdx + 1)) {
    if (c.category >= 0 && !/^human$/i.test(text(r[c.category]))) continue;
    const name = text(r[c.name]);
    if (!name) continue;
    const inn = text(r[c.inn >= 0 ? c.inn : c.substance])
      .split(/\s*;\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    medicines.push({
      name,
      inn,
      status: text(r[c.status]),
      generic: yes(r[c.generic]),
      biosimilar: yes(r[c.biosimilar]),
      orphan: yes(r[c.orphan]),
      authorised: date(r[c.authorised]),
      ended: c.ended >= 0 ? date(r[c.ended]) : null,
      holder: c.holder >= 0 ? text(r[c.holder]) || null : null,
      url: c.url >= 0 ? text(r[c.url]) || null : null,
    });
  }
  return { generated, medicines };
}

/** The medicine has exactly these active substances. */
export function sameSubstances(ingredients: string[], inn: string[]): boolean {
  if (!ingredients.length || ingredients.length !== inn.length) return false;
  return ingredients.every((i) => inn.some((n) => sameIngredient(i, n))) && inn.every((n) => ingredients.some((i) => sameIngredient(i, n)));
}

export interface EuProtection {
  /** Earliest centrally authorised reference medicine (not generic, not biosimilar) with these substances. */
  reference: EmaMedicine | null;
  dataExclusivityEnd: string | null;
  marketProtectionEnd: string | null;
  /** Market protection with the one-year extension for a new indication. */
  marketProtectionMaxEnd: string | null;
  /** Orphan reference medicines with their 10-year market exclusivity end. */
  orphan: { medicine: EmaMedicine; end: string }[];
  /** All centrally authorised medicines with these substances. */
  medicines: EmaMedicine[];
  generics: number;
  /**
   * Medicines left out as reference because their EPAR says they rely on another medicine's data
   * (hybrid, generic, biosimilar or informed-consent application), with the medicine they rely on.
   */
  relying?: { medicine: EmaMedicine; kind: string; reference: string | null }[];
}

/** EPAR legal type per medicine name (from /api/ema-legal): kind and the reference medicine named. */
export type EparTypes = Record<string, { kind: string; reference: string | null }>;

export function euProtection(ingredients: string[], data: EmaData, epar?: EparTypes | null): EuProtection | null {
  const medicines = data.medicines.filter((m) => sameSubstances(ingredients, m.inn));
  if (!medicines.length) return null;
  const relies = (m: EmaMedicine) => !!epar?.[m.name] && epar[m.name].kind !== "full";
  const candidates = medicines.filter((m) => !m.generic && !m.biosimilar && m.authorised);
  const relying = candidates.filter(relies).map((m) => ({ medicine: m, kind: epar![m.name].kind, reference: epar![m.name].reference }));
  const refs = candidates
    .filter((m) => !relies(m))
    .sort((a, b) => (a.authorised! < b.authorised! ? -1 : 1));
  const reference = refs[0] ?? null;
  const ma = reference?.authorised ?? null;
  return {
    reference,
    dataExclusivityEnd: ma ? addMonths(ma, 96) : null,
    marketProtectionEnd: ma ? addMonths(ma, 120) : null,
    marketProtectionMaxEnd: ma ? addMonths(ma, 132) : null,
    orphan: refs.filter((m) => m.orphan).map((m) => ({ medicine: m, end: addMonths(m.authorised!, 120) })),
    medicines,
    generics: medicines.filter((m) => m.generic || m.biosimilar).length + relying.length,
    relying,
  };
}

/** Reference-medicine candidates (not flagged generic / biosimilar), first authorised first: their EPARs are read. */
export function referenceCandidates(ingredients: string[], data: EmaData, max = 4): EmaMedicine[] {
  return data.medicines
    .filter((m) => sameSubstances(ingredients, m.inn) && !m.generic && !m.biosimilar && m.authorised && m.url)
    .sort((a, b) => (a.authorised! < b.authorised! ? -1 : 1))
    .slice(0, max);
}
