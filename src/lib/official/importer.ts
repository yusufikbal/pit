/**
 * Reading an official file (XLSX, CSV or JSON) with a source adapter: header row found, columns
 * recognised, dates normalised, ingredients split, a hash per record, duplicates and faulty rows
 * reported. Nothing is guessed: a field the file does not have stays null.
 */
import { createHash } from "node:crypto";
import { CsvStream } from "../brazil/anvisa";
import { excelSerialToIso, readXlsx, type CellValue } from "../library/xlsx";
import type { SourceAdapter, ProductField } from "./adapters";
import type { ImportDiff, ImportIssue, OfficialProduct } from "./model";

export interface ParsedFile {
  columns: string[];
  /** Field → column index. */
  mapping: Partial<Record<ProductField, number>>;
  unknownColumns: string[];
  records: OfficialProduct[];
  issues: ImportIssue[];
  duplicates: number;
  /** Rows as read (header first), kept as the raw snapshot. */
  rows: string[][];
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");
const valid = (y: number, m: number, d: number) => y > 1900 && y < 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31;

/** A date as the source writes it → ISO, or null (never guessed when ambiguous beyond the adapter's order). */
export function normalizeDate(v: CellValue | string | undefined, order: "dmy" | "mdy"): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return v > 20000 && v < 80000 ? excelSerialToIso(v) : null;
  const s = String(v).trim();
  if (!s) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return valid(+m[1], +m[2], +m[3]) ? `${m[1]}-${m[2]}-${m[3]}` : null;
  m = /^(\d{1,2})[\s\-/.]+([A-Za-z]{3,9})[\s\-/.,]+(\d{4})$/.exec(s);
  if (m) {
    const mo = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1;
    return mo && valid(+m[3], mo, +m[1]) ? `${m[3]}-${pad(mo)}-${pad(+m[1])}` : null;
  }
  m = /^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/.exec(s);
  if (m) {
    const mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1;
    return mo && valid(+m[3], mo, +m[2]) ? `${m[3]}-${pad(mo)}-${pad(+m[2])}` : null;
  }
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(s);
  if (m) {
    let [d, mo] = order === "dmy" ? [+m[1], +m[2]] : [+m[2], +m[1]];
    if (mo > 12 && d <= 12) [d, mo] = [mo, d];
    return valid(+m[3], mo, d) ? `${m[3]}-${pad(mo)}-${pad(d)}` : null;
  }
  return null;
}

/** "EMPAGLIFLOZIN, METFORMIN HYDROCHLORIDE" → ["empagliflozin", "metformin hydrochloride"]. */
export function splitIngredients(raw: string | null): string[] {
  if (!raw) return [];
  return raw
    .split(/\s*(?:[,;+|]|\/(?!\s*\d)|\band\b|\n)\s*/i)
    .map((s) => s.replace(/\s+/g, " ").replace(/^[-–•\s]+|[-–•\s]+$/g, "").trim().toLowerCase())
    .filter((s) => s && !/^\d/.test(s));
}

const text = (v: CellValue | undefined) => (v === null || v === undefined ? "" : typeof v === "number" ? String(v) : String(v).replace(/\s+/g, " ").trim());

/** File bytes → rows of text (XLSX first sheet, CSV with , or ; or tab, JSON array of objects). */
export function fileRows(bytes: Uint8Array, fileName: string): CellValue[][] {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".xlsx")) return readXlsx(bytes).rows;
  const str = new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");
  if (lower.endsWith(".json")) {
    const data = JSON.parse(str) as unknown;
    const list = Array.isArray(data) ? data : Array.isArray((data as { data?: unknown }).data) ? (data as { data: unknown[] }).data : null;
    if (!list || !list.length || typeof list[0] !== "object") throw new Error("The JSON file must hold an array of records.");
    const keys = [...new Set(list.flatMap((o) => Object.keys(o as object)))];
    return [keys, ...list.map((o) => keys.map((k) => ((o as Record<string, unknown>)[k] ?? null) as CellValue))];
  }
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    const first = str.split(/\r?\n/, 1)[0];
    const sep = [";", "\t", ","].map((c) => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0];
    const rows: string[][] = [];
    const csv = new CsvStream((r) => rows.push(r), sep);
    csv.push(str);
    csv.end();
    return rows;
  }
  throw new Error("Upload an .xlsx, .csv or .json file.");
}

const norm = (h: string) => h.toLowerCase().replace(/[\s_]+/g, " ").replace(/[^a-z0-9 ().#/-]/g, "").trim();

/** The header row (among the first 15) and the field → column mapping. */
export function mapColumns(rows: CellValue[][], adapter: SourceAdapter) {
  let best = { at: -1, score: 0 };
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const cells = rows[i].map((c) => norm(text(c)));
    const score = Object.values(adapter.columns).filter((names) => names!.some((n) => cells.includes(n))).length;
    if (score > best.score) best = { at: i, score };
  }
  if (best.at < 0 || best.score < 2) return null;
  const header = rows[best.at].map((c) => text(c));
  const cells = header.map(norm);
  const mapping: Partial<Record<ProductField, number>> = {};
  for (const [field, names] of Object.entries(adapter.columns) as [ProductField, string[]][]) {
    for (const n of names) {
      const i = cells.indexOf(n);
      if (i >= 0 && !Object.values(mapping).includes(i)) {
        mapping[field] = i;
        break;
      }
    }
  }
  const used = new Set(Object.values(mapping));
  return { headerAt: best.at, header, mapping, unknownColumns: header.filter((h, i) => h && !used.has(i)) };
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export function parseOfficialFile(
  bytes: Uint8Array,
  fileName: string,
  adapter: SourceAdapter,
  opts: { now: string; sourceLastUpdated?: string | null } = { now: new Date().toISOString() },
): ParsedFile {
  const rows = fileRows(bytes, fileName);
  const map = mapColumns(rows, adapter);
  if (!map) throw new Error("No header row with the expected columns found (e.g. Product name, Active ingredient, Registered on).");
  if (map.mapping.product_name === undefined) throw new Error("The file has no product name column.");
  const issues: ImportIssue[] = [];
  const records: OfficialProduct[] = [];
  const seen = new Set<string>();
  let duplicates = 0;
  const get = (r: CellValue[], f: ProductField) => (map.mapping[f] === undefined ? null : r[map.mapping[f]!]);
  const str = (r: CellValue[], f: ProductField) => text(get(r, f) ?? undefined) || null;
  for (let i = map.headerAt + 1; i < rows.length; i++) {
    const r = rows[i];
    const rowNo = i + 1;
    if (!r.some((c) => text(c))) continue;
    const name = str(r, "product_name");
    if (!name) {
      issues.push({ row: rowNo, message: "No product name: row skipped." });
      continue;
    }
    const rawDate = get(r, "registration_date");
    const date = normalizeDate(rawDate ?? undefined, adapter.dateOrder);
    if (rawDate !== null && rawDate !== undefined && text(rawDate) && !date) issues.push({ row: rowNo, message: `Date not read: "${text(rawDate)}" (kept empty).` });
    const ingredientRaw = str(r, "active_ingredient_raw");
    const officialId = str(r, "official_product_id");
    const fields = {
      official_product_id: officialId,
      registration_number: str(r, "registration_number"),
      product_name: name,
      active_ingredient_raw: ingredientRaw,
      strength: str(r, "strength"),
      dosage_form: str(r, "dosage_form"),
      route_of_administration: str(r, "route_of_administration"),
      manufacturer: str(r, "manufacturer"),
      marketing_authorisation_holder: str(r, "marketing_authorisation_holder"),
      country_of_origin: str(r, "country_of_origin"),
      registration_date: date,
      registration_status: str(r, "registration_status"),
      product_classification: str(r, "product_classification"),
      originator_status: str(r, "originator_status"),
    };
    const hash = sha(JSON.stringify(fields));
    // Without the source's own id, a record is identified by what makes it a distinct registration.
    const key =
      officialId ??
      fields.registration_number ??
      sha(JSON.stringify([fields.product_name, fields.strength, fields.dosage_form, fields.manufacturer, fields.registration_date])).slice(0, 20);
    const internal = `${adapter.country}:${adapter.id}:${key}`;
    if (seen.has(internal)) {
      duplicates++;
      continue;
    }
    seen.add(internal);
    records.push({
      internal_id: internal,
      country_code: adapter.country,
      source_id: adapter.id,
      ...fields,
      active_ingredient_normalized: splitIngredients(ingredientRaw),
      registration_date_type: date ? adapter.registrationDateType : null,
      source_url: adapter.sourceUrl,
      source_record_url: str(r, "source_record_url") ?? (officialId && adapter.recordUrl ? adapter.recordUrl(officialId) : null),
      source_last_updated: opts.sourceLastUpdated ?? null,
      retrieved_at: opts.now,
      verified_at: opts.now,
      raw_record_hash: hash,
      source_row: rowNo,
    });
  }
  if (map.mapping.active_ingredient_raw === undefined) issues.unshift({ row: null, message: "The file has no active-ingredient column: products can only be matched by name." });
  return {
    columns: map.header,
    mapping: map.mapping,
    unknownColumns: map.unknownColumns,
    records,
    issues,
    duplicates,
    rows: rows.slice(map.headerAt).map((r) => r.map((c) => text(c))),
  };
}

/** What an import would change: by PIT id and record hash. `merge` keeps records the file does not have. */
export function diffRecords(current: OfficialProduct[], next: OfficialProduct[], mode: "replace" | "merge"): ImportDiff & { removedIds: string[]; changedIds: string[]; addedIds: string[] } {
  const before = new Map(current.map((r) => [r.internal_id, r]));
  const now = new Set(next.map((r) => r.internal_id));
  const addedIds: string[] = [];
  const changedIds: string[] = [];
  let unchanged = 0;
  for (const r of next) {
    const b = before.get(r.internal_id);
    if (!b) addedIds.push(r.internal_id);
    else if (b.raw_record_hash !== r.raw_record_hash) changedIds.push(r.internal_id);
    else unchanged++;
  }
  const removedIds = mode === "replace" ? current.filter((r) => !now.has(r.internal_id)).map((r) => r.internal_id) : [];
  return { added: addedIds.length, changed: changedIds.length, unchanged, removed: removedIds.length, duplicates: 0, addedIds, changedIds, removedIds };
}

/** The dataset after an import: unchanged records keep their first retrieval date. */
export function mergeRecords(current: OfficialProduct[], next: OfficialProduct[], mode: "replace" | "merge"): OfficialProduct[] {
  const before = new Map(current.map((r) => [r.internal_id, r]));
  const out = next.map((r) => {
    const b = before.get(r.internal_id);
    return b && b.raw_record_hash === r.raw_record_hash ? { ...r, retrieved_at: b.retrieved_at } : r;
  });
  if (mode === "merge") {
    const ids = new Set(next.map((r) => r.internal_id));
    out.push(...current.filter((r) => !ids.has(r.internal_id)));
  }
  return out;
}
