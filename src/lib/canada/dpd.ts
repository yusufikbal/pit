/**
 * Health Canada Drug Product Database (DPD) REST API: every drug product (DIN) with its company,
 * status (Marketed, Approved, Dormant, Cancelled …), dates and route of administration.
 * https://health-products.canada.ca/api/documentation/dpd-documentation-en.html
 */
import { innKey } from "../inn";
import { routeGroup, type RouteGroup } from "../library/productForm";

export const DPD_API = "https://health-products.canada.ca/api/drug";

export interface CaProduct {
  din: string;
  brand: string;
  company: string | null;
  /** DPD status, e.g. Marketed, Approved, Dormant, Cancelled Post Market. */
  status: string;
  /** Date of the current status. */
  statusDate: string | null;
  /** First marketing date, when given. */
  marketed: string | null;
  routes: string[];
  ingredients: string[];
}

export interface CaProducts {
  products: CaProduct[];
  /** Products the DPD lists for the ingredient name but not read (cap reached). */
  notRead: number;
}

/** Products with exactly the record's ingredients and (when stated) its route group. */
export function caProductsFor(ingredients: string[], group: RouteGroup | null, list: CaProduct[]): CaProduct[] {
  const want = ingredients.map(innKey);
  return list.filter((p) => {
    const have = p.ingredients.map(innKey);
    if (have.length !== want.length || !want.every((w) => have.includes(w))) return false;
    if (!group || !p.routes.length) return true;
    return p.routes.some((r) => routeGroup(r) === group);
  });
}

/** A product is on the Canadian market now when its DPD status is Marketed. */
export const isMarketed = (p: CaProduct) => /^marketed$/i.test(p.status);
