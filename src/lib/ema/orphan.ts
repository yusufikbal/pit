/**
 * EMA orphan designations (the data behind the public register at iris.ema.europa.eu/odpublicregister),
 * from EMA's download "medicines-output-orphan_designations-report_en.xlsx".
 */
import type { CellValue } from "../library/xlsx";
import { excelSerialToIso } from "../library/xlsx";
import { sameIngredient } from "../library/search";

export const EMA_ORPHAN_URL = "https://www.ema.europa.eu/en/documents/report/medicines-output-orphan_designations-report_en.xlsx";
export const IRIS_ORPHAN_REGISTER = "https://iris.ema.europa.eu/odpublicregister/";

export interface OrphanDesignation {
  substance: string;
  medicine: string | null;
  /** Date of designation (or refusal). */
  date: string | null;
  intendedUse: string;
  number: string;
  /** Positive (designated), Withdrawn, Expired, Negative. */
  status: string;
  url: string | null;
}

const text = (v: CellValue | undefined) => (v === null || v === undefined ? "" : String(v).replace(/\s+/g, " ").trim());
function date(v: CellValue | undefined): string | null {
  if (typeof v === "number") return excelSerialToIso(v);
  const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(text(v));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

export function parseOrphanRows(rows: CellValue[][]): OrphanDesignation[] {
  const h = rows.findIndex((r) => r.some((c) => text(c) === "Active substance") && r.some((c) => text(c) === "EU designation number"));
  if (h < 0) throw new Error("The EMA orphan designation report has an unexpected layout.");
  const head = rows[h].map((c) => text(c).toLowerCase());
  const col = (name: string) => head.findIndex((x) => x.startsWith(name));
  const c = {
    med: col("medicine name"),
    sub: col("active substance"),
    date: col("date of designation"),
    use: col("intended use"),
    num: col("eu designation number"),
    st: col("status"),
    url: col("orphan designation url"),
  };
  const out: OrphanDesignation[] = [];
  for (const r of rows.slice(h + 1)) {
    const number = text(r[c.num]);
    const substance = text(r[c.sub]);
    if (!number || !substance) continue;
    out.push({
      substance,
      medicine: text(r[c.med]) || null,
      date: date(r[c.date]),
      intendedUse: text(r[c.use]),
      number,
      status: text(r[c.st]) || "—",
      url: text(r[c.url]) || null,
    });
  }
  return out;
}

/** Designations for any of the medicine's active substances (salts ignored). */
export function designationsFor(ingredients: string[], all: OrphanDesignation[]): OrphanDesignation[] {
  return all
    .filter((d) => ingredients.some((i) => sameIngredient(i, d.substance)))
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
}
