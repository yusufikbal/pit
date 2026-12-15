/**
 * Drugs@FDA (openFDA drug/drugsfda): approved applications, used here for biologics (BLA), which
 * the Orange Book does not list. Each product says whether it is the reference drug.
 */
import { routeGroup, type RouteGroup } from "../library/productForm";

export const DRUGSFDA_API = "https://api.fda.gov/drug/drugsfda.json";

export interface UsApplication {
  application: string;
  sponsor: string | null;
  /** Original approval (ORIG submission, status AP). */
  approved: string | null;
  brands: string[];
  reference: boolean;
  forms: string[];
  marketing: string[];
}

interface Raw {
  application_number: string;
  sponsor_name?: string;
  products?: { brand_name?: string; reference_drug?: string; dosage_form?: string; route?: string; marketing_status?: string }[];
  submissions?: { submission_type?: string; submission_status?: string; submission_status_date?: string }[];
}

const iso = (s?: string) => (s && /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : null);

export function blaQuery(ingredients: string[]): string {
  return [...ingredients.map((i) => `products.active_ingredients.name:"${i.toUpperCase().replace(/"/g, "")}"`), "application_number:BLA*"].join("+AND+");
}

export function parseApplications(results: Raw[], group: RouteGroup | null): UsApplication[] {
  return results
    .map((r) => {
      const products = (r.products ?? []).filter((p) => !group || !p.route || routeGroup(`${p.route} ${p.dosage_form ?? ""}`) === group || !routeGroup(`${p.route} ${p.dosage_form ?? ""}`));
      const orig = (r.submissions ?? []).find((s) => s.submission_type === "ORIG" && s.submission_status === "AP");
      return {
        application: r.application_number.replace(/^BLA/, "BLA "),
        sponsor: r.sponsor_name ?? null,
        approved: iso(orig?.submission_status_date),
        brands: [...new Set(products.map((p) => p.brand_name).filter((b): b is string => !!b))],
        reference: products.some((p) => /^yes$/i.test(p.reference_drug ?? "")),
        forms: [...new Set(products.map((p) => [p.dosage_form, p.route].filter(Boolean).join(" · ").toLowerCase()))],
        marketing: [...new Set(products.map((p) => p.marketing_status).filter((m): m is string => !!m))],
      };
    })
    .filter((a) => a.brands.length);
}
