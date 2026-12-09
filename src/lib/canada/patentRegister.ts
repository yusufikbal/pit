/**
 * Health Canada Patent Register (Patent Register Database Download, Patent.zip).
 *
 * The archive holds three text tables with a header row (Health Canada data dictionary):
 *   Drugs              DRUG_ID, MEDICINAL_INGREDIENT, BRAND_NAME, ROUTE_OF_ADMINISTRATION,
 *                      STRENGTH_PER_UNIT, HUMAN_OR_VET, THERAPEUTIC_CLASS, DOSAGE_FORM, DIN
 *   Patent_Service     FORM_ID, DRUG_ID, PATENT_NUMBER, CATEGORY, FILING_DATE, DATE_GRANTED,
 *                      EXPIRATION_DATE, … (contact fields, not kept)
 *   Submission_Certif  (not used)
 * The delimiter and date format are not documented, so both are detected.
 */
import { unzipSync, strFromU8 } from "fflate";
import { normalizeIngredient, sameIngredient } from "../library/search";

export const HC_PATENT_REGISTER_ZIP = "https://pr-rdb.hc-sc.gc.ca/patent/Patent.zip";
export const HC_PATENT_REGISTER_PAGE =
  "https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/patent-register/database-download.html";

export interface HcDrug {
  drugId: string;
  ingredients: string;
  brand: string;
  din: string | null;
  form: string | null;
  strength: string | null;
}

export interface HcListedPatent {
  drugId: string;
  patent: string;
  category: string | null;
  filed: string | null;
  granted: string | null;
  expires: string | null;
}

export interface HcPatentRegister {
  meta: { version: number; updatedAt: string; updatedBy: string; fileName: string; drugs: number; patents: number };
  drugs: HcDrug[];
  patents: HcListedPatent[];
}

const MONTHS: Record<string, string> = { JAN: "01", FEB: "02", MAR: "03", APR: "04", MAY: "05", JUN: "06", JUL: "07", AUG: "08", SEP: "09", OCT: "10", NOV: "11", DEC: "12" };

/** Dates as Oracle exports write them: 2031-01-24, 2031-01-24 00:00:00, 24-JAN-31, 24-JAN-2031, 2031/01/24, 24/01/2031. */
export function hcDate(v: string | undefined): string | null {
  const s = (v ?? "").trim().toUpperCase();
  if (!s) return null;
  let m = /^(\d{4})[-/](\d{2})[-/](\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})-([A-Z]{3})-(\d{2}|\d{4})/.exec(s);
  if (m && MONTHS[m[2]]) {
    const y = m[3].length === 4 ? m[3] : Number(m[3]) > 60 ? `19${m[3]}` : `20${m[3]}`;
    return `${y}-${MONTHS[m[2]]}-${m[1].padStart(2, "0")}`;
  }
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

/** Splits a delimited text table (delimiter detected from the header; quotes allowed). */
export function readTable(text: string): { header: string[]; rows: string[][] } {
  const s = text.replace(/^﻿/, "");
  const firstLine = s.split(/\r?\n/, 1)[0] ?? "";
  const sep = ["|", "\t", ";", ","].map((c) => ({ c, n: firstLine.split(c).length })).sort((a, b) => b.n - a.n)[0].c;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") q = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const clean = rows.filter((r) => r.some((c) => c.trim()));
  return { header: (clean[0] ?? []).map((h) => h.trim().toUpperCase().replace(/\s+/g, "_")), rows: clean.slice(1) };
}

export interface RegisterParse {
  drugs: HcDrug[];
  patents: HcListedPatent[];
  files: { name: string; table: string; rows: number }[];
  warnings: string[];
  errors: string[];
}

/** Reads Patent.zip (or the tables themselves when the archive is unpacked into one zip). Human-use drugs only. */
export function parsePatentRegisterZip(data: Uint8Array): RegisterParse {
  const warnings: string[] = [];
  const errors: string[] = [];
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, { filter: (f) => f.originalSize < 80 * 1024 * 1024 });
  } catch (e) {
    return { drugs: [], patents: [], files: [], warnings, errors: [`The archive could not be opened: ${(e as Error).message}`] };
  }
  const seen: RegisterParse["files"] = [];
  let drugs: HcDrug[] = [];
  let patents: HcListedPatent[] = [];
  let vet = 0;
  for (const [name, bytes] of Object.entries(files)) {
    if (name.endsWith("/")) continue;
    const { header, rows } = readTable(strFromU8(bytes));
    const col = (h: string) => header.indexOf(h);
    if (col("MEDICINAL_INGREDIENT") >= 0 && col("DRUG_ID") >= 0) {
      const c = { id: col("DRUG_ID"), ing: col("MEDICINAL_INGREDIENT"), brand: col("BRAND_NAME"), hv: col("HUMAN_OR_VET"), din: col("DIN"), form: col("DOSAGE_FORM"), str: col("STRENGTH_PER_UNIT") };
      for (const r of rows) {
        if (c.hv >= 0 && /vet/i.test(r[c.hv] ?? "")) {
          vet++;
          continue;
        }
        const id = (r[c.id] ?? "").trim();
        if (!id) continue;
        drugs.push({
          drugId: id,
          ingredients: (r[c.ing] ?? "").trim(),
          brand: (r[c.brand] ?? "").trim(),
          din: (r[c.din] ?? "").trim() || null,
          form: (r[c.form] ?? "").trim() || null,
          strength: (r[c.str] ?? "").trim() || null,
        });
      }
      seen.push({ name, table: "Drugs", rows: rows.length });
    } else if (col("PATENT_NUMBER") >= 0 && col("DRUG_ID") >= 0 && col("EXPIRATION_DATE") >= 0) {
      const c = { id: col("DRUG_ID"), pn: col("PATENT_NUMBER"), cat: col("CATEGORY"), f: col("FILING_DATE"), g: col("DATE_GRANTED"), e: col("EXPIRATION_DATE") };
      let badDates = 0;
      for (const r of rows) {
        const pn = (r[c.pn] ?? "").replace(/\D/g, "");
        if (!pn) continue;
        const expires = hcDate(r[c.e]);
        if (!expires && (r[c.e] ?? "").trim()) badDates++;
        patents.push({
          drugId: (r[c.id] ?? "").trim(),
          patent: pn,
          category: (r[c.cat] ?? "").trim() || null,
          filed: hcDate(r[c.f]),
          granted: hcDate(r[c.g]),
          expires,
        });
      }
      if (badDates) warnings.push(`${badDates} expiry date(s) could not be read in ${name}.`);
      seen.push({ name, table: "Patent_Service", rows: rows.length });
    } else {
      seen.push({ name, table: header.includes("SUB_FORM_ID") ? "Submission_Certif (not used)" : "not recognised", rows: rows.length });
    }
  }
  if (!drugs.length) errors.push("No Drugs table (DRUG_ID, MEDICINAL_INGREDIENT …) was found in the archive.");
  if (!patents.length) errors.push("No Patent_Service table (DRUG_ID, PATENT_NUMBER, EXPIRATION_DATE …) was found in the archive.");
  const human = new Set(drugs.map((d) => d.drugId));
  const before = patents.length;
  patents = patents.filter((p) => human.has(p.drugId));
  if (vet) warnings.push(`${vet} veterinary drug(s) left out; ${before - patents.length} of their patent listings too.`);
  drugs = drugs.filter((d) => d.ingredients);
  return { drugs, patents, files: seen, warnings, errors };
}

/** Ingredients written in the register, e.g. "DOLUTEGRAVIR (DOLUTEGRAVIR SODIUM), LAMIVUDINE". */
export function registerDrugIngredients(cell: string): string[] {
  return cell
    .replace(/\([^()]*\)/g, " ")
    .split(/\s*(?:,|\/|;|\bAND\b|&)\s*/i)
    .map((s) => s.trim())
    .filter((s) => normalizeIngredient(s).length >= 3);
}

export interface ListedPatent {
  patent: string;
  category: string | null;
  filed: string | null;
  granted: string | null;
  expires: string | null;
  /** Products (brand names) that list it. */
  brands: string[];
}

/** Patents listed for drugs with exactly the medicine's ingredients. */
export function patentsForIngredients(ingredients: string[], reg: Pick<HcPatentRegister, "drugs" | "patents"> | null): ListedPatent[] {
  if (!reg || !ingredients.length) return [];
  const drugIds = new Map<string, string>();
  for (const d of reg.drugs) {
    const ing = registerDrugIngredients(d.ingredients);
    if (ing.length !== ingredients.length) continue;
    if (ingredients.every((i) => ing.some((x) => sameIngredient(i, x))) && ing.every((x) => ingredients.some((i) => sameIngredient(i, x))))
      drugIds.set(d.drugId, d.brand);
  }
  const by = new Map<string, ListedPatent>();
  for (const p of reg.patents) {
    const brand = drugIds.get(p.drugId);
    if (brand === undefined) continue;
    const e = by.get(p.patent) ?? { patent: p.patent, category: p.category, filed: p.filed, granted: p.granted, expires: p.expires, brands: [] };
    if (brand && !e.brands.includes(brand)) e.brands.push(brand);
    if (p.expires && (!e.expires || p.expires > e.expires)) e.expires = p.expires;
    by.set(p.patent, e);
  }
  return [...by.values()].sort((a, b) => (a.expires ?? "").localeCompare(b.expires ?? "") || a.patent.localeCompare(b.patent));
}
