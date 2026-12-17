/**
 * The earliest FDA approval of a single active substance (Drugs@FDA: original submissions with
 * status "approved", any application type). Older applications may carry no original approval
 * date: the earliest date found is then later than the real first approval, which keeps every
 * conclusion drawn from it on the safe side.
 */
import { innKey, usAdoptedName } from "../inn";

export const DRUGSFDA = "https://api.fda.gov/drug/drugsfda.json";

interface Raw {
  application_number: string;
  products?: { brand_name?: string; active_ingredients?: { name?: string }[] }[];
  submissions?: { submission_type?: string; submission_status?: string; submission_status_date?: string }[];
}

export function firstApprovalQuery(ingredient: string): string {
  const name = usAdoptedName(ingredient).toUpperCase().replace(/"/g, "");
  return `openfda.generic_name:"${name}"`;
}

/** Earliest approval of an application with a product of exactly this one substance. */
export function earliestApproval(ingredient: string, results: Raw[]): { date: string; application: string; brand: string | null } | null {
  const want = innKey(ingredient);
  let best: { date: string; application: string; brand: string | null } | null = null;
  for (const r of results) {
    const product = (r.products ?? []).find((p) => (p.active_ingredients ?? []).length === 1 && innKey(p.active_ingredients![0].name ?? "") === want);
    if (!product) continue;
    for (const s of r.submissions ?? []) {
      if (s.submission_type !== "ORIG" || s.submission_status !== "AP" || !/^\d{8}$/.test(s.submission_status_date ?? "")) continue;
      const d = s.submission_status_date!;
      const iso = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
      if (!best || iso < best.date) best = { date: iso, application: r.application_number, brand: product.brand_name ?? null };
    }
  }
  return best;
}
