/**
 * Molecule ↔ national product matching. A product matches a record only when its set of active
 * ingredients is the record's set: salts and hydrates are the same active substance
 * ("empagliflozin" = "empagliflozin"; "tenofovir alafenamide fumarate" = "tenofovir alafenamide"),
 * esters / prodrugs are not ("tenofovir disoproxil" ≠ "tenofovir alafenamide"), combinations are
 * not the single substance. The dosage form decides the route group (oral ≠ injectable). Spelling
 * look-alikes are only candidates for review, never matches.
 */
import { innKey } from "../inn";
import { routeGroup, type RouteGroup } from "../library/productForm";
import type { OfficialProduct } from "./model";

export interface MatchResult {
  /** Same ingredient set and (when the record states one) same route group. */
  products: OfficialProduct[];
  /** Same ingredients, another route group (e.g. tablets for an injection record). */
  otherForms: OfficialProduct[];
  /** Combinations that contain the record's ingredients (not the record's product). */
  combinations: OfficialProduct[];
  /** Near spellings (one or two letters apart): to review, never counted. */
  candidates: OfficialProduct[];
  /** Products without an ingredient column value, matched by nothing. */
  unmatchedNoIngredient: number;
}

function lev(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

export function productRoute(p: OfficialProduct): RouteGroup | null {
  return routeGroup(`${p.route_of_administration ?? ""} ${p.dosage_form ?? ""}`) ?? routeGroup(p.product_name);
}

export function matchProducts(ingredients: string[], group: RouteGroup | null, list: OfficialProduct[]): MatchResult {
  const want = [...new Set(ingredients.map(innKey).filter(Boolean))].sort();
  const out: MatchResult = { products: [], otherForms: [], combinations: [], candidates: [], unmatchedNoIngredient: 0 };
  if (!want.length) return out;
  for (const p of list) {
    if (!p.active_ingredient_normalized.length) {
      out.unmatchedNoIngredient++;
      continue;
    }
    const have = [...new Set(p.active_ingredient_normalized.map(innKey).filter(Boolean))].sort();
    if (have.length === want.length && have.every((h, i) => h === want[i])) {
      const g = productRoute(p);
      if (group && g && g !== group) out.otherForms.push(p);
      else out.products.push(p);
    } else if (have.length > want.length && want.every((w) => have.includes(w))) out.combinations.push(p);
    else if (have.length === want.length && have.every((h, i) => h === want[i] || (h.slice(0, 5) === want[i].slice(0, 5) && lev(h, want[i], 2) <= 2))) out.candidates.push(p);
  }
  return out;
}

/** Earliest registration date among matched products — the earliest found, not the first authorisation. */
export function earliestFound(list: OfficialProduct[]): OfficialProduct | null {
  return [...list].filter((p) => p.registration_date).sort((a, b) => a.registration_date!.localeCompare(b.registration_date!))[0] ?? null;
}
