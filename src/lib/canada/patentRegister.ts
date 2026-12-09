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
import { unzipSync } from "fflate";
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
  const s = text.replace(/^\uFEFF/, "");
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
  files: { name: string; table: string; rows: number; firstLine: string }[];
  warnings: string[];
  errors: string[];
}

/** Text of a table file: UTF-8, UTF-16 (with or without BOM) or Latin-1. */
export function decodeText(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b.subarray(2));
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b.subarray(2));
  const sample = b.subarray(0, 2000);
  let zeros = 0;
  for (let i = 0; i < sample.length; i++) if (sample[i] === 0) zeros++;
  if (sample.length && zeros / sample.length > 0.3) return new TextDecoder(sample[0] === 0 ? "utf-16be" : "utf-16le").decode(b);
  const utf8 = new TextDecoder("utf-8").decode(b);
  return (utf8.match(/�/g)?.length ?? 0) > 5 ? new TextDecoder("latin1").decode(b) : utf8;
}

/** Field names of the three tables, in the order of Health Canada's data dictionary. */
const DRUGS_FIELDS = ["DRUG_ID", "MEDICINAL_INGREDIENT", "BRAND_NAME", "ROUTE_OF_ADMINISTRATION", "STRENGTH_PER_UNIT", "HUMAN_OR_VET", "THERAPEUTIC_CLASS", "DOSAGE_FORM", "DIN"];
const PATENT_FIELDS = ["FORM_ID", "DRUG_ID", "PATENT_NUMBER", "CATEGORY", "FILING_DATE", "DATE_GRANTED", "EXPIRATION_DATE", "SERVICE_COMPANY_NAME", "FIRST_NAME", "LAST_NAME", "POSITION_TITLE", "ADDRESS", "CITY", "PROVINCES", "POSTAL_CODE"];

/** "#DRUG_ID" → DRUG_ID, "MEDICINAL_INGREDIENT_E" → MEDICINAL_INGREDIENT (Health Canada writes an _E / _F language suffix). */
const normHead = (h: string) =>
  h
    .replace(/^\uFEFF/, "")
    .trim()
    .replace(/^"|"$/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .replace(/_(E|F)$/, "");

/** All files, also inside archives nested in the archive. */
function unzipAll(data: Uint8Array, depth = 0): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {};
  const files = unzipSync(data, { filter: (f) => f.originalSize < 120 * 1024 * 1024 });
  for (const [name, bytes] of Object.entries(files)) {
    if (name.endsWith("/")) continue;
    if (/\.zip$/i.test(name) && depth < 2) Object.assign(out, unzipAll(bytes, depth + 1));
    else out[name] = bytes;
  }
  return out;
}

/**
 * Reads Patent.zip. Tables are recognised by their header (any spelling of the field names) or,
 * without a header row, by the file name and number of columns. Human-use drugs only.
 */
export function parsePatentRegisterZip(data: Uint8Array): RegisterParse {
  const warnings: string[] = [];
  const errors: string[] = [];
  let files: Record<string, Uint8Array>;
  try {
    files = unzipAll(data);
  } catch (e) {
    return { drugs: [], patents: [], files: [], warnings, errors: [`The archive could not be opened: ${(e as Error).message}`] };
  }
  const seen: RegisterParse["files"] = [];
  let drugs: HcDrug[] = [];
  let patents: HcListedPatent[] = [];
  let vet = 0;
  // Health Canada ships each table twice, in English (_e) and French (_f): read the English one.
  const names = Object.keys(files);
  const hasEnglish = (n: string) => names.includes(n.replace(/_f(\.\w+)$/i, "_e$1"));
  for (const [name, bytes] of Object.entries(files)) {
    if (/_f\.\w+$/i.test(name) && hasEnglish(name)) {
      seen.push({ name, table: "French copy (not used)", rows: 0, firstLine: "" });
      continue;
    }
    const text = decodeText(bytes);
    const firstLine = (text.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0] ?? "").slice(0, 160);
    const t = readTable(text);
    let header = t.header.map(normHead);
    let rows = t.rows;
    const lower = name.toLowerCase();
    const looksLikeHeader = header.includes("DRUG_ID") || header.includes("PATENT_NUMBER") || header.includes("SUB_FORM_ID");
    if (!looksLikeHeader) {
      // No header row: the first line is data. Recognise the table by name and width.
      const width = t.header.length;
      rows = [t.header, ...t.rows];
      if (/drug/.test(lower) && width >= 8 && width <= 10) header = DRUGS_FIELDS;
      else if (/patent/.test(lower) && width >= 7 && width <= 16) header = PATENT_FIELDS;
      else {
        seen.push({ name, table: "not recognised", rows: rows.length, firstLine });
        continue;
      }
    }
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
      seen.push({ name, table: looksLikeHeader ? "Drugs" : "Drugs (no header row)", rows: rows.length, firstLine });
    } else if (col("PATENT_NUMBER") >= 0 && col("DRUG_ID") >= 0) {
      const c = { id: col("DRUG_ID"), pn: col("PATENT_NUMBER"), cat: col("CATEGORY"), f: col("FILING_DATE"), g: col("DATE_GRANTED"), e: col("EXPIRATION_DATE") };
      let badDates = 0;
      for (const r of rows) {
        const pn = (r[c.pn] ?? "").replace(/\D/g, "");
        if (!pn) continue;
        const expires = c.e >= 0 ? hcDate(r[c.e]) : null;
        if (c.e >= 0 && !expires && (r[c.e] ?? "").trim()) badDates++;
        patents.push({
          drugId: (r[c.id] ?? "").trim(),
          patent: pn,
          category: c.cat >= 0 ? (r[c.cat] ?? "").trim() || null : null,
          filed: c.f >= 0 ? hcDate(r[c.f]) : null,
          granted: c.g >= 0 ? hcDate(r[c.g]) : null,
          expires,
        });
      }
      if (badDates) warnings.push(`${badDates} expiry date(s) could not be read in ${name}.`);
      seen.push({ name, table: looksLikeHeader ? "Patent_Service" : "Patent_Service (no header row)", rows: rows.length, firstLine });
    } else {
      seen.push({ name, table: header.includes("SUB_FORM_ID") ? "Submission_Certif (not used)" : "not recognised", rows: rows.length, firstLine });
    }
  }
  const describe = () =>
    seen
      .filter((f) => f.firstLine)
      .map((f) => `${f.name}: “${f.firstLine}”`)
      .join(" | ") || "the archive is empty";
  if (!drugs.length) errors.push(`No Drugs table (DRUG_ID, MEDICINAL_INGREDIENT …) was found. Files read: ${describe()}`);
  else if (!patents.length) errors.push(`No Patent_Service table (DRUG_ID, PATENT_NUMBER …) was found. Files read: ${describe()}`);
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
