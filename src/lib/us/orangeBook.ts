/**
 * PIT US: FDA Orange Book (openFDA drug/orangebook) → approved products with exactly the
 * medicine's active ingredients, their listed US patents and regulatory exclusivities.
 *
 *  - Patents: one row per patent number; "*PED" listings add 6 months of paediatric exclusivity.
 *  - drug_substance_flag marks a drug substance (molecule) patent, drug_product_flag a
 *    formulation / product patent; a use code marks a method-of-use listing.
 *  - Exclusivities as listed (NCE, ODE, NPP, PED, …) with their expiry dates.
 */
import { sameIngredient } from "../library/search";

export const ORANGE_BOOK_API = "https://api.fda.gov/drug/orangebook.json";
export const usPatentUrl = (n: string) => `https://patents.google.com/patent/US${n}`;

interface ObIngredient {
  name: string;
  strength?: string;
}
interface ObProduct {
  active_ingredients?: ObIngredient[];
  brand_name?: string;
  application_type?: string;
  application_number?: string;
  application_full_name?: string;
  dosage_form?: string;
  route?: string;
  marketing_status?: string;
  reference_listed_drug?: boolean;
}
interface ObPatent {
  patent_number: string;
  expiration_date?: string;
  drug_substance_flag?: boolean;
  drug_product_flag?: boolean;
  patent_use_code?: string;
  patent_delist_flag?: boolean;
}
export interface ObRecord {
  product_number?: string;
  approval_date?: string;
  approved_prior_to_1982?: boolean;
  products: ObProduct[];
  patents?: ObPatent[];
  exclusivity?: { exclusivity_code: string; exclusivity_expiration_date: string }[];
}

export interface UsPatent {
  number: string;
  expires: string | null;
  /** Expiry with paediatric exclusivity (*PED listing), if any. */
  ped: string | null;
  substance: boolean;
  product: boolean;
  /** Method-of-use codes (U-…). */
  uses: string[];
}

export interface UsExclusivity {
  code: string;
  expires: string;
}

export interface UsProduct {
  brand: string;
  /** e.g. "NDA 211994" */
  application: string;
  holder: string | null;
  /** First approval among the product's strengths; "pre-1982" when approved before 1 January 1982. */
  approval: string | null;
  forms: string[];
  marketing: string[];
  patents: UsPatent[];
  exclusivities: UsExclusivity[];
}

export interface UsResult {
  /** openFDA last_updated. */
  updated: string | null;
  products: UsProduct[];
  /** All listed patents of these products, merged. */
  patents: UsPatent[];
  exclusivities: UsExclusivity[];
}

const iso = (s: string | undefined | null) => (s && /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : null);
const later = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);
const title = (s: string) => s.toLowerCase().replace(/(^|[\s/-])\w/g, (m) => m.toUpperCase());

export const EXCLUSIVITY: Record<string, string> = {
  NCE: "New chemical entity",
  NP: "New product",
  NPP: "New patient population",
  NDF: "New dosage form",
  NC: "New combination",
  NS: "New strength",
  NR: "New route",
  NE: "New ester or salt",
  RTO: "Rx-to-OTC switch",
  ODE: "Orphan drug",
  PED: "Paediatric",
  PC: "Patent challenge (180 days)",
  CGT: "Competitive generic therapy",
  GAIN: "Antibiotic (GAIN)",
  W: "Waived",
  I: "New indication",
  D: "New dosing schedule",
  M: "Other",
};
export function exclusivityLabel(code: string): string {
  const base = code.replace(/\*$/, "");
  return EXCLUSIVITY[base] ?? EXCLUSIVITY[base.split("-")[0]] ?? code;
}

/** Exactly the medicine's ingredients (salts ignored). */
function sameSet(ingredients: string[], names: string[]): boolean {
  if (ingredients.length !== names.length) return false;
  return ingredients.every((i) => names.some((n) => sameIngredient(i, n))) && names.every((n) => ingredients.some((i) => sameIngredient(i, n)));
}

function mergePatents(into: Map<string, UsPatent>, list: ObPatent[]) {
  for (const p of list) {
    if (p.patent_delist_flag) continue;
    const base = p.patent_number.replace(/\*.*$/, "");
    const e = into.get(base) ?? { number: base, expires: null, ped: null, substance: false, product: false, uses: [] };
    const exp = iso(p.expiration_date);
    if (/\*PED/i.test(p.patent_number)) e.ped = later(e.ped, exp);
    else e.expires = later(e.expires, exp);
    if (p.drug_substance_flag) e.substance = true;
    if (p.drug_product_flag) e.product = true;
    if (p.patent_use_code && !e.uses.includes(p.patent_use_code)) e.uses.push(p.patent_use_code);
    into.set(base, e);
  }
}

const byExpiry = (a: UsPatent, b: UsPatent) => (a.expires ?? "").localeCompare(b.expires ?? "") || a.number.localeCompare(b.number);

function mergeExcl(list: UsExclusivity[]): UsExclusivity[] {
  const m = new Map<string, string>();
  for (const x of list) m.set(x.code, later(m.get(x.code) ?? null, x.expires)!);
  return [...m.entries()].map(([code, expires]) => ({ code, expires })).sort((a, b) => a.expires.localeCompare(b.expires) || a.code.localeCompare(b.code));
}

export function buildUsResult(ingredients: string[], records: ObRecord[], updated: string | null): UsResult {
  const groups = new Map<string, { p: UsProduct; pats: Map<string, UsPatent>; excl: UsExclusivity[] }>();
  const allPats = new Map<string, UsPatent>();
  const allExcl: UsExclusivity[] = [];
  for (const r of records) {
    const p = r.products?.[0];
    if (!p) continue;
    const names = (p.active_ingredients ?? []).map((i) => i.name);
    if (!sameSet(ingredients, names)) continue;
    const application = `${p.application_type === "A" ? "ANDA" : p.application_type === "N" ? "NDA" : p.application_type ?? ""} ${p.application_number ?? ""}`.trim();
    const key = `${p.brand_name}|${application}`;
    const g = groups.get(key) ?? {
      p: {
        brand: title(p.brand_name ?? "—"),
        application,
        holder: p.application_full_name ?? null,
        approval: null,
        forms: [],
        marketing: [],
        patents: [],
        exclusivities: [],
      },
      pats: new Map<string, UsPatent>(),
      excl: [],
    };
    const approval = r.approved_prior_to_1982 ? "pre-1982" : iso(r.approval_date);
    if (approval === "pre-1982" || g.p.approval === "pre-1982") g.p.approval = "pre-1982";
    else if (approval && (!g.p.approval || approval < g.p.approval)) g.p.approval = approval;
    const form = [p.dosage_form, p.route].filter(Boolean).map((s) => s!.toLowerCase()).join(" · ");
    if (form && !g.p.forms.includes(form)) g.p.forms.push(form);
    const ms = (p.marketing_status ?? "").toLowerCase();
    if (ms && !g.p.marketing.includes(ms)) g.p.marketing.push(ms);
    mergePatents(g.pats, r.patents ?? []);
    mergePatents(allPats, r.patents ?? []);
    for (const x of r.exclusivity ?? []) {
      const e = iso(x.exclusivity_expiration_date);
      if (!e) continue;
      g.excl.push({ code: x.exclusivity_code, expires: e });
      allExcl.push({ code: x.exclusivity_code, expires: e });
    }
    groups.set(key, g);
  }
  const products = [...groups.values()]
    .map((g) => ({ ...g.p, patents: [...g.pats.values()].sort(byExpiry), exclusivities: mergeExcl(g.excl) }))
    .sort((a, b) => (a.approval ?? "9").localeCompare(b.approval ?? "9") || a.brand.localeCompare(b.brand));
  return { updated: iso(updated?.replace(/-/g, "")) ?? updated, products, patents: [...allPats.values()].sort(byExpiry), exclusivities: mergeExcl(allExcl) };
}

/** openFDA query for records whose product contains each ingredient. */
export function orangeBookQuery(ingredients: string[]): string {
  return ingredients.map((i) => `products.active_ingredients.name:"${i.toUpperCase().replace(/"/g, "")}"`).join(" AND ");
}
