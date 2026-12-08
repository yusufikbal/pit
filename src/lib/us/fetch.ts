import "server-only";
import { TtlCache } from "../epo/cache";
import { normalizeIngredient } from "../library/search";
import { buildUsResult, ORANGE_BOOK_API, orangeBookQuery, type ObRecord, type UsResult } from "./orangeBook";

const cache = new TtlCache<UsResult>(12 * 3600 * 1000, 300);

/** FDA Orange Book products, patents and exclusivities for exactly these ingredients. */
export async function getUsOrangeBook(ingredients: string[]): Promise<UsResult> {
  const names = ingredients.map((i) => normalizeIngredient(i)).filter(Boolean);
  const key = [...names].sort().join("+");
  const hit = cache.get(key);
  if (hit) return hit;
  const q = encodeURIComponent(orangeBookQuery(names));
  let records: ObRecord[] = [];
  let updated: string | null = null;
  for (let skip = 0, total = 1; skip < total && skip < 5000; ) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20_000);
    try {
      const res = await fetch(`${ORANGE_BOOK_API}?search=${q}&limit=1000&skip=${skip}`, { signal: ctrl.signal, cache: "no-store" });
      if (res.status === 404) break; // openFDA: no match
      if (!res.ok) throw new Error(`FDA answered HTTP ${res.status}.`);
      const j = (await res.json()) as { meta: { last_updated: string; results: { total: number } }; results: ObRecord[] };
      updated = j.meta.last_updated;
      total = j.meta.results.total;
      records = records.concat(j.results);
      skip += j.results.length;
      if (!j.results.length) break;
    } finally {
      clearTimeout(timer);
    }
  }
  const data = buildUsResult(names, records, updated);
  cache.set(key, data);
  return data;
}
