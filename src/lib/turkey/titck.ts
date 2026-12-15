/**
 * TİTCK "Ruhsatlı Beşeri Tıbbi Ürünler Listesi" (licensed human medicinal products, weekly Excel):
 * the rows PIT needs, matched to a library record by active ingredient and dosage form.
 */
import type { CellValue } from "../library/xlsx";
import { excelSerialToIso } from "../library/xlsx";
import type { RouteGroup } from "../library/productForm";

export interface TrProduct {
  name: string;
  /** Active ingredients as TİTCK writes them (Turkish INN). */
  inn: string[];
  atc: string | null;
  holder: string | null;
  /** Licence date (ISO). */
  licensed: string | null;
  licence: string | null;
  /** Licence suspended (TİTCK column: 1, 2 or 3). */
  suspended: boolean;
}

export interface TrProducts {
  /** Date in the file name (the weekly list's date), ISO. */
  asOf: string | null;
  source: "live" | "copy";
  products: TrProduct[];
}

const str = (v: CellValue) => (v === null || v === undefined ? "" : String(v).replace(/ /g, " ").trim());
const date = (v: CellValue): string | null => {
  if (typeof v === "number") return excelSerialToIso(v);
  const s = str(v);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s) ?? null;
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const t = /^(\d{1,2})[./](\d{1,2})[./](\d{4})/.exec(s);
  return t ? `${t[3]}-${t[2].padStart(2, "0")}-${t[1].padStart(2, "0")}` : null;
};

/** Rows of the first sheet → products (header row found by its "ÜRÜN ADI" and "ETKİN MADDE" columns). */
export function parseTitckRows(rows: CellValue[][]): TrProduct[] {
  const h = rows.findIndex((r) => r.some((c) => /ÜRÜN ADI/i.test(str(c))) && r.some((c) => /ETK[İI]N MADDE/i.test(str(c))));
  if (h < 0) return [];
  const head = rows[h].map((c) => str(c).toUpperCase());
  const col = (re: RegExp) => head.findIndex((c) => re.test(c));
  const name = col(/ÜRÜN ADI/);
  const inn = col(/ETK[İI]N MADDE/);
  const atc = col(/ATC/);
  const holder = col(/RUHSAT SAH[İI]B[İI]/);
  const licensed = col(/RUHSAT TAR[İI]H[İI]/);
  const licence = col(/RUHSAT NUMARASI/);
  const suspended = col(/ASKIDA/);
  const out: TrProduct[] = [];
  for (const r of rows.slice(h + 1)) {
    const n = str(r[name]);
    const i = str(r[inn]);
    if (!n || !i) continue;
    const s = suspended >= 0 ? str(r[suspended]) : "";
    out.push({
      name: n,
      inn: i.split(/\s*(?:\+|,|;|\/|\bve\b)\s*/i).map((x) => x.trim()).filter(Boolean),
      atc: atc >= 0 ? str(r[atc]) || null : null,
      holder: holder >= 0 ? str(r[holder]) || null : null,
      licensed: licensed >= 0 ? date(r[licensed]) : null,
      licence: licence >= 0 ? str(r[licence]) || null : null,
      suspended: /^[123]$/.test(s),
    });
  }
  return out;
}

/**
 * Spelling-independent key of an INN, so "Semaglutide" (English) meets "Semaglutid" (Turkish) and
 * "Dexamethasone" meets "Dekzametazon": diacritics folded, ph→f, th→t, x→ks, c→k, z→s, y→i,
 * h dropped, double letters single, final vowel dropped. Salt words are not part of the key.
 */
export function innKey(s: string): string {
  return s
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i")
    .split(/\s+/)[0]
    .replace(/ph/g, "f")
    .replace(/th/g, "t")
    .replace(/x/g, "ks")
    .replace(/c/g, "k")
    .replace(/z/g, "s")
    .replace(/y/g, "i")
    .replace(/h/g, "")
    .replace(/(.)\1+/g, "$1")
    .replace(/[^a-z]/g, "")
    .replace(/[aeiou]$/, "");
}

const TR_FORMS: [RouteGroup, RegExp][] = [
  ["injectable", /ENJEKS[İI]YON|[İI]NF[ÜU]ZYON|FLAKON|AMPUL|KALEM|ŞIRINGA|ŞIRINGA|İMPLANT|IMPLANT|SUBKUTAN|İNTRAVEN|INTRAVEN/i],
  ["inhalation", /[İI]NHALASYON|[İI]NHALER|NEB[ÜU]L/i],
  ["nasal", /NAZAL|BURUN/i],
  ["ophthalmic", /GÖZ|GOZ|OFTALM/i],
  ["transdermal", /TRANSDERMAL|BANT|FLASTER/i],
  ["rectal-vaginal", /F[İI]T[İI]L|OV[ÜU]L|VAJ[İI]NAL|REKTAL/i],
  ["topical", /KREM|MERHEM|JEL\b|LOSYON|KÖP[ÜU]K|SPREY.*C[İI]LT|HAR[İI]C[İI]/i],
  ["oral", /TABLET|KAPS[ÜU]L|ŞURUP|SURUP|SÜSPANS|SUSPANS|SAŞE|SASE|GRAN[ÜU]L|ORAL|DAMLA/i],
];

export function trRouteGroup(name: string): RouteGroup | null {
  for (const [g, re] of TR_FORMS) if (re.test(name)) return g;
  return null;
}

/** Products with exactly the record's active ingredients (and its dosage form, when stated). */
export function trProductsFor(ingredients: string[], group: RouteGroup | null, list: TrProduct[]): TrProduct[] {
  const want = ingredients.map(innKey);
  return list.filter((p) => {
    const have = p.inn.map(innKey);
    if (have.length !== want.length || !want.every((w) => have.includes(w))) return false;
    if (!group) return true;
    const g = trRouteGroup(p.name);
    return !g || g === group;
  });
}

/** The brand of a product name: the words before the first strength or form word. */
export function trBrand(name: string): string {
  const m = /^(.*?)(?=\s+\d|\s+%|\s+(?:ENJEKS|TABLET|KAPS|KREM|FİLM|FILM|ORAL|ŞURUP|İNFÜZ|INFUZ|FLAKON))/i.exec(name);
  return (m?.[1] ?? name.split(/\s+/)[0]).trim();
}
