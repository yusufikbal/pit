/**
 * INVIMA "Código Único de Medicamentos" (CUM) on datos.gov.co (Socrata): medicines with a current
 * sanitary registration in Colombia, one row per registration × presentation × active ingredient.
 */
import { innKey } from "../inn";
import type { RouteGroup } from "../library/productForm";

export const CO_DATASETS = [
  { id: "i7cb-raxc", label: "current" },
  { id: "vgr4-gemg", label: "renewal in progress" },
] as const;

export interface CoRow {
  expediente?: string;
  producto?: string;
  titular?: string;
  registrosanitario?: string;
  fechaexpedicion?: string;
  estadoregistro?: string;
  viaadministracion?: string;
  formafarmaceutica?: string;
  principioactivo?: string;
  modalidad?: string;
}

export interface CoProduct {
  name: string;
  holder: string | null;
  registration: string;
  issued: string | null;
  status: string;
  form: string | null;
  route: string | null;
  ingredients: string[];
}

const usDate = (s?: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s ?? "");
  return m ? `${m[3]}-${m[1]}-${m[2]}` : null;
};

/** Rows → one product per file (expediente), with all of its active ingredients. */
export function coProducts(rows: CoRow[]): CoProduct[] {
  const by = new Map<string, CoProduct>();
  for (const r of rows) {
    const key = r.expediente ?? r.registrosanitario ?? "";
    if (!key || !r.producto) continue;
    const p =
      by.get(key) ??
      ({
        name: r.producto.replace(/\s*®\s*/g, " ").replace(/\s+/g, " ").trim(),
        holder: r.titular?.trim() || null,
        registration: r.registrosanitario ?? key,
        issued: usDate(r.fechaexpedicion),
        status: r.estadoregistro ?? "",
        form: r.formafarmaceutica ?? null,
        route: r.viaadministracion ?? null,
        ingredients: [],
      } satisfies CoProduct);
    if (r.principioactivo && !p.ingredients.includes(r.principioactivo.trim())) p.ingredients.push(r.principioactivo.trim());
    by.set(key, p);
  }
  return [...by.values()];
}

const CO_ROUTES: [RouteGroup, RegExp][] = [
  ["injectable", /SUBCUT|INTRAVEN|INTRAMUSC|PARENTER|INTRAV[IÍ]TRE|INTRATEC|INYECT/i],
  ["inhalation", /INHAL/i],
  ["nasal", /NASAL/i],
  ["ophthalmic", /OFT[AÁ]LM|OCULAR/i],
  ["transdermal", /TRANSD[EÉ]RM/i],
  ["rectal-vaginal", /VAGINAL|RECTAL/i],
  ["topical", /T[OÓ]PIC|CUT[AÁ]NE|D[EÉ]RMIC/i],
  ["oral", /ORAL|BUCAL|SUBLINGUAL/i],
];
const coRoute = (s: string | null): RouteGroup | null => {
  if (!s) return null;
  for (const [g, re] of CO_ROUTES) if (re.test(s)) return g;
  return null;
};

export function coProductsFor(ingredients: string[], group: RouteGroup | null, list: CoProduct[]): CoProduct[] {
  const want = ingredients.map(innKey);
  return list.filter((p) => {
    const have = p.ingredients.map(innKey);
    if (have.length !== want.length || !want.every((w) => have.includes(w))) return false;
    const g = coRoute(p.route) ?? coRoute(p.form);
    return !group || !g || g === group;
  });
}

/** The search stem for an INN in Spanish data: its first letters after ph→f, th→t, y→i. */
export function coStem(inn: string): string {
  return inn
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ph/g, "f")
    .replace(/th/g, "t")
    .replace(/y/g, "i")
    .replace(/[^a-z]/g, "")
    .slice(0, 6)
    .toUpperCase();
}
