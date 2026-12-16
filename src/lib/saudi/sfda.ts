/**
 * SFDA open data: registered human medicines, locally made and imported (Excel files published on
 * https://www.sfda.gov.sa/ar/open-data). Each row: trade name, scientific name, SFDA drug type
 * (NCE, Generic, Biological, Radiopharmaceutical), legal status, manufacturer and its country.
 * No approval dates and no dosage form column (the form is read from the trade name when written).
 */
import type { CellValue } from "../library/xlsx";
import { innKey } from "../inn";
import { routeGroup, type RouteGroup } from "../library/productForm";

export interface SaProduct {
  trade: string;
  inn: string[];
  /** SFDA drug type as published: NCE, Generic, Biological, Radiopharmaceutical. */
  type: string;
  legal: string | null;
  manufacturer: string | null;
  country: string | null;
  origin: "local" | "import";
}

const str = (v: CellValue) => (v === null || v === undefined ? "" : String(v).trim());

export function parseSfdaRows(rows: CellValue[][], origin: "local" | "import"): SaProduct[] {
  const h = rows.findIndex((r) => r.some((c) => /^TradeName$/i.test(str(c))) && r.some((c) => /^ScientificName$/i.test(str(c))));
  if (h < 0) return [];
  const col = (name: string) => rows[h].findIndex((c) => str(c).toLowerCase() === name.toLowerCase());
  const [trade, sci, type, legal, man, ctry] = ["TradeName", "ScientificName", "DrugType", "LegalStatus", "Manufacturer_Name", "Manufacturer_Country"].map(col);
  const seen = new Set<string>();
  const out: SaProduct[] = [];
  for (const r of rows.slice(h + 1)) {
    const t = str(r[trade]);
    const s = str(r[sci]);
    if (!t || !s) continue;
    const key = `${t}|${s}|${str(r[man])}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      trade: t,
      inn: s.split(/\s*[,+/]\s*|\s+and\s+/i).map((x) => x.trim()).filter(Boolean),
      type: str(r[type]) || "Not stated",
      legal: str(r[legal]) || null,
      manufacturer: str(r[man]) || null,
      country: str(r[ctry]) || null,
      origin,
    });
  }
  return out;
}

/** Products with exactly the record's ingredients; the form, when the trade name states one, must match. */
export function saProductsFor(ingredients: string[], group: RouteGroup | null, list: SaProduct[]): SaProduct[] {
  const want = ingredients.map(innKey);
  return list.filter((p) => {
    const have = p.inn.map(innKey);
    if (have.length !== want.length || !want.every((w) => have.includes(w))) return false;
    const g = routeGroup(p.trade);
    return !group || !g || g === group;
  });
}
