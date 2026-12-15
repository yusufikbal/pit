/**
 * MRI (HMA Mutual Recognition Index) product exports, uploaded by the user.
 *
 * The export's layout is not fixed here: columns are found by their header
 * (product name, active substance / INN, procedure number and type, outcome,
 * date, RMS / CMS, holder, legal basis). The upload preview shows which header
 * was read for which field, so the mapping can be checked before publishing.
 *
 * Use in PIT: the earliest positive, non-generic DCP / MRP authorisation of a
 * medicine starts EU data protection where there is no centralised product.
 */
import { inferDayMonthOrder, parseNumericDate, type DayMonthOrder } from "../dates";
import { excelSerialToIso, type CellValue } from "../library/xlsx";
import { sameSubstances } from "../ema/medicines";

export type MriField = "name" | "inn" | "procedure" | "type" | "outcome" | "date" | "rms" | "cms" | "holder" | "legalBasis" | "atc";

export interface MriProduct {
  name: string;
  inn: string[];
  procedure: string | null;
  type: string | null;
  outcome: string | null;
  /** ISO date of the outcome / authorisation, as read. */
  date: string | null;
  rms: string | null;
  cms: string | null;
  holder: string | null;
  legalBasis: string | null;
  atc: string | null;
}

export interface MriMeta {
  version: number;
  updatedAt: string;
  updatedBy: string;
  files: string[];
  products: number;
}

export interface MriData {
  meta: MriMeta;
  products: MriProduct[];
}

export interface MriParse {
  products: MriProduct[];
  /** Field → header text it was read from. */
  mapping: Partial<Record<MriField, string>>;
  headerRow: number;
  warnings: string[];
  errors: string[];
}

const FIELD_RULES: { field: MriField; re: RegExp }[] = [
  // Order matters: the first rule that matches a header wins, and each header is used once.
  { field: "type", re: /procedure\s*type|type\s*of\s*procedure|^type$|^procedure\s*kind/ },
  { field: "procedure", re: /procedure\s*(number|no\.?|nr\.?|id)|^procedure$|^mr\s*number/ },
  { field: "legalBasis", re: /legal\s*basis|^basis/ },
  { field: "outcome", re: /outcome(?!\s*date)|^status$|procedure\s*status/ },
  { field: "date", re: /date\s*of\s*outcome|outcome\s*date|end\s*of\s*procedure|^eop|approval\s*date|authori[sz]ation\s*date|date/ },
  { field: "inn", re: /\binn\b|active\s*substance|substances?$|active\s*ingredient|common\s*name/ },
  { field: "name", re: /product\s*name|^name$|medicinal\s*product|trade\s*name|^product$/ },
  { field: "rms", re: /^rms\b|reference\s*member\s*state/ },
  { field: "cms", re: /^cms\b|concerned\s*member\s*states?/ },
  { field: "holder", re: /holder|applicant|company|^mah$/ },
  { field: "atc", re: /\batc\b/ },
];

const text = (v: CellValue | undefined) => (v === null || v === undefined ? "" : String(v).replace(/\s+/g, " ").trim());

/** A date cell: Excel serial, ISO, or day / month / year in the column's order (see `inferDayMonthOrder`). */
export function toIsoDate(v: CellValue | undefined, order: DayMonthOrder = "dmy"): string | null {
  if (typeof v === "number") return excelSerialToIso(v);
  const s = text(v);
  if (!s) return null;
  return parseNumericDate(s, order);
}

/** Map headers to fields; returns null when the row does not look like a header. */
function mapHeader(row: CellValue[]): Partial<Record<MriField, number>> | null {
  const map: Partial<Record<MriField, number>> = {};
  const used = new Set<number>();
  for (const { field, re } of FIELD_RULES) {
    if (map[field] !== undefined) continue;
    const i = row.findIndex((c, idx) => !used.has(idx) && re.test(text(c).toLowerCase()));
    if (i >= 0) {
      map[field] = i;
      used.add(i);
    }
  }
  return map.name !== undefined && (map.inn !== undefined || map.procedure !== undefined) ? map : null;
}

export function splitSubstances(s: string): string[] {
  return s
    .split(/\s*(?:[;+|]|\/|,\s(?=[a-z])|\band\b)\s*/i)
    .map((x) => x.trim())
    .filter((x) => x.length >= 3);
}

export function parseMriRows(rows: CellValue[][]): MriParse {
  const warnings: string[] = [];
  const errors: string[] = [];
  let headerRow = -1;
  let map: Partial<Record<MriField, number>> | null = null;
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    map = mapHeader(rows[i]);
    if (map) {
      headerRow = i;
      break;
    }
  }
  if (!map) {
    errors.push("No header row with a product name and an active substance or procedure number was found in the first 20 rows.");
    return { products: [], mapping: {}, headerRow: -1, warnings, errors };
  }
  const header = rows[headerRow];
  const mapping: Partial<Record<MriField, string>> = {};
  for (const [f, i] of Object.entries(map) as [MriField, number][]) mapping[f] = text(header[i]);
  if (map.inn === undefined) warnings.push("No active substance column: products cannot be matched to medicines.");
  if (map.date === undefined) warnings.push("No date column: data protection cannot be calculated.");

  const get = (r: CellValue[], f: MriField) => (map![f] === undefined ? undefined : r[map![f]!]);
  const products: MriProduct[] = [];
  let noDate = 0;
  // Exports can write dates day-first or month-first: the column decides (03/20/2026 → month-first).
  const order = inferDayMonthOrder(rows.slice(headerRow + 1).map((r) => text(get(r, "date"))).filter(Boolean));
  for (const r of rows.slice(headerRow + 1)) {
    const name = text(get(r, "name"));
    if (!name) continue;
    const date = toIsoDate(get(r, "date"), order);
    if (map.date !== undefined && !date && text(get(r, "date"))) noDate++;
    products.push({
      name,
      inn: splitSubstances(text(get(r, "inn"))),
      procedure: text(get(r, "procedure")) || null,
      type: text(get(r, "type")) || null,
      outcome: text(get(r, "outcome")) || null,
      date,
      rms: text(get(r, "rms")) || null,
      cms: text(get(r, "cms")) || null,
      holder: text(get(r, "holder")) || null,
      legalBasis: text(get(r, "legalBasis")) || null,
      atc: text(get(r, "atc")) || null,
    });
  }
  if (noDate) warnings.push(`${noDate} date(s) could not be read.`);
  if (!products.length) errors.push("No product rows below the header.");
  return { products, mapping, headerRow: headerRow + 1, warnings, errors };
}

/** Minimal CSV reader: quotes, doubled quotes, and "," / ";" / tab separators. */
export function readCsv(src: string): string[][] {
  const s = src.replace(/^﻿/, "");
  const first = s.split(/\r?\n/, 1)[0] ?? "";
  const sep = [";", "\t", ","].map((c) => ({ c, n: first.split(c).length })).sort((a, b) => b.n - a.n)[0].c;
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
    } else if (ch === '"') q = true;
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
  return rows.filter((r) => r.some((c) => c.trim()));
}

const productKey = (p: MriProduct) => `${p.procedure ?? ""}|${p.name.toLowerCase()}|${p.holder ?? ""}`;

/** Add new products to the stored ones (same procedure + name + holder: replaced). */
export function mergeProducts(current: MriProduct[], incoming: MriProduct[]): { products: MriProduct[]; added: number; updated: number } {
  const m = new Map(current.map((p) => [productKey(p), p]));
  let added = 0;
  let updated = 0;
  for (const p of incoming) {
    const k = productKey(p);
    if (m.has(k)) updated++;
    else added++;
    m.set(k, p);
  }
  return { products: [...m.values()], added, updated };
}

const GENERIC = /10\s*\(\s*1\s*\)|10\s*\(\s*3\s*\)|10\s*\(\s*4\s*\)|generic|biosimilar|hybrid|informed\s*consent|10\s*c\b/i;
const NEGATIVE = /negative|refus|withdrawn|terminated|rejected/i;

export function isGenericProduct(p: MriProduct): boolean {
  return !!p.legalBasis && GENERIC.test(p.legalBasis);
}

/** MRI products with exactly the medicine's active substances. */
export function mriProductsFor(ingredients: string[], data: MriData | null): MriProduct[] {
  if (!data) return [];
  return data.products
    .filter((p) => p.inn.length && sameSubstances(ingredients, p.inn))
    .sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9"));
}

/** Earliest positive, non-generic DCP / MRP authorisation: the start of data protection. */
export function mriFirstAuthorisation(products: MriProduct[]): { date: string; name: string; product: MriProduct } | null {
  const p = products.find((x) => x.date && !isGenericProduct(x) && !(x.outcome && NEGATIVE.test(x.outcome)));
  return p ? { date: p.date!, name: `${p.name}${p.procedure ? ` (${p.procedure})` : ""}`, product: p } : null;
}
