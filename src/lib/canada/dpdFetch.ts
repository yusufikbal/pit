import "server-only";
import { persistent } from "../persistentCache";
import { DPD_API, type CaProduct, type CaProducts } from "./dpd";

const CAP = 80;

async function get<T>(path: string): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20_000);
  try {
    const res = await fetch(`${DPD_API}/${path}${path.includes("?") ? "&" : "?"}lang=en&type=json`, { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

type Ai = { drug_code: number; ingredient_name: string };
type Dp = { drug_code: number; drug_identification_number: string; brand_name: string; company_name: string | null; class_name: string };
type St = { status: string; history_date: string | null; original_market_date: string | null };
type Rt = { route_of_administration_name: string };

/** Human drug products in the DPD that contain the first ingredient (all ingredients read per product). */
async function fetchProducts(ingredients: string[]): Promise<CaProducts> {
  const hits = await get<Ai[]>(`activeingredient/?ingredientname=${encodeURIComponent(ingredients[0])}`);
  const codes = [...new Set((Array.isArray(hits) ? hits : []).map((h) => h.drug_code))];
  const read = codes.slice(0, CAP);
  const out: CaProduct[] = [];
  let next = 0;
  async function worker() {
    while (next < read.length) {
      const code = read[next++];
      try {
        const [dp, st, rt, ai] = await Promise.all([
          get<Dp>(`drugproduct/?id=${code}`),
          get<St>(`status/?id=${code}`),
          get<Rt[]>(`route/?id=${code}`),
          ingredients.length > 1 ? get<Ai[]>(`activeingredient/?id=${code}`) : Promise.resolve(null),
        ]);
        if (!dp?.drug_identification_number || (dp.class_name && !/human/i.test(dp.class_name))) continue;
        out.push({
          din: dp.drug_identification_number,
          brand: dp.brand_name,
          company: dp.company_name,
          status: st?.status ?? "Unknown",
          statusDate: st?.history_date ?? null,
          marketed: st?.original_market_date ?? null,
          routes: (Array.isArray(rt) ? rt : []).map((r) => r.route_of_administration_name),
          ingredients: ai ? [...new Set(ai.map((a) => a.ingredient_name))] : hits.filter((h) => h.drug_code === code).map((h) => h.ingredient_name),
        });
      } catch {
        /* one product not read: left out */
      }
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));
  return { products: out, notRead: codes.length - read.length };
}

/** Canadian drug products for these ingredients, cached for a day. */
export async function getCaProducts(ingredients: string[]): Promise<CaProducts> {
  const key = ingredients.map((i) => i.trim().toLowerCase()).sort().join("+");
  return persistent(["dpd-products-v1", key], 24 * 3600, () => fetchProducts(ingredients));
}
