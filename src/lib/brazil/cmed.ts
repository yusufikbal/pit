/**
 * CMED price list (ANVISA open data "TA_PRECO_MEDICAMENTO.csv"): every priced presentation of a
 * registered medicine, with its 13-digit registration number, the presentation text (strength,
 * dosage form, package — "1,34 MG/ML SOL INJ SC CT …") and the product type (Novo, Genérico,
 * Similar, Biológico, Específico …). The first 9 digits are the ANVISA product registration, so
 * the list supplies the dosage form that the registrations file lacks. Medicines without a
 * regulated price are not in the list.
 */
import type { RouteGroup } from "../library/productForm";

export const CMED_CSV = "https://dados.anvisa.gov.br/dados/TA_PRECO_MEDICAMENTO.csv";

export interface CmedEntry {
  /** CMED product type as written. */
  type: string;
  /** Up to four presentation texts. */
  presentations: string[];
  groups: RouteGroup[];
}

export type CmedIndex = Record<string, CmedEntry>;

/** Route groups of a CMED presentation (Brazilian abbreviations; "IV/INAL" gives two). */
const GROUPS: [RouteGroup, RegExp][] = [
  ["ophthalmic", /\b(OFT|OFTAL\w*|OC)\b/],
  ["nasal", /\b(NAS|NASAL)\b/],
  ["inhalation", /\b(INAL|INALACAO|INALAÇÃO|INALAT\w*|NEBUL\w*)\b/],
  ["transdermal", /\b(TRANSD|ADES)\b/],
  ["rectal-vaginal", /\b(VAG|SUP|RETAL|OVULO)\b/],
  ["injectable", /\b(INJ|INJCT|INFUS|INFU|INF|IV|IM|DEPOT|IMPLANTE|SER PREENC)\b/],
  ["topical", /\b(CREM|POM|LOC|DERM|TOP|PAST|CAPI|ESMALTE)\b|\bGEL\b(?!\s+(MOLE|DURA)\b)(?!.*\bOR\b)/],
  ["oral", /\b(COM|CAP|DRG|XPE|ELX|ORODISP|SUBL|EFEV|GRAN|PAS|OR|ORAL)\b/],
];

export function cmedGroups(presentation: string): RouteGroup[] {
  const t = presentation.toUpperCase();
  const out = GROUPS.filter(([, re]) => re.test(t)).map(([g]) => g);
  // Next to a specific route, "oral" and "topical" words describe a diluent, a device or the base
  // ("POM OFT" is an eye ointment, "CREM VAG" a vaginal cream), not a second route.
  const specific = out.filter((g) => g !== "oral" && g !== "topical");
  return specific.length ? specific : out;
}

/** Collects the index from parsed rows (header row first). */
export function cmedCollector() {
  const index: CmedIndex = {};
  let col: { reg: number; pres: number; type: number } | null = null;
  return {
    index,
    row(r: string[]) {
      if (!col) {
        const h = r.map((x) => x.replace(/^\uFEFF/, "").trim().toUpperCase());
        col = {
          reg: h.indexOf("REGISTRO"),
          pres: h.findIndex((x) => x.startsWith("APRESENTA")),
          type: h.findIndex((x) => x.startsWith("TIPO DE PRODUTO")),
        };
        if (col.reg < 0 || col.pres < 0 || col.type < 0) throw new Error("CMED columns changed");
        return;
      }
      const reg = (r[col.reg] ?? "").replace(/\D/g, "");
      if (reg.length < 9) return;
      const key = reg.slice(0, 9);
      const pres = (r[col.pres] ?? "").replace(/\s+/g, " ").trim();
      const type = (r[col.type] ?? "").trim();
      const e = (index[key] ??= { type: /^[-\s]*$/.test(type) ? "" : type, presentations: [], groups: [] });
      if (pres && e.presentations.length < 4 && !e.presentations.includes(pres)) e.presentations.push(pres);
      for (const g of pres ? cmedGroups(pres) : []) if (!e.groups.includes(g)) e.groups.push(g);
    },
  };
}
