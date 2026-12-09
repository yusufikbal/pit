import "server-only";
import { TtlCache } from "../epo/cache";
import { normalizeIngredient } from "../library/search";
import { buildUsResult, ORANGE_BOOK_API, orangeBookQuery, type ObRecord, type UsResult } from "./orangeBook";
import { persistent } from "../persistentCache";

const cache = new TtlCache<UsResult>(12 * 3600 * 1000, 300);

/** FDA Orange Book products, patents and exclusivities for exactly these ingredients. */
export async function getUsOrangeBook(ingredients: string[]): Promise<UsResult> {
  const names = ingredients.map((i) => normalizeIngredient(i)).filter(Boolean);
  const key = [...names].sort().join("+");
  const hit = cache.get(key);
  if (hit) return hit;
  const data = await persistent(["orange-book-v1", key], 12 * 3600, () => fetchOrangeBook(names));
  cache.set(key, data);
  return data;
}

async function fetchOrangeBook(names: string[]): Promise<UsResult> {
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
  return buildUsResult(names, records, updated);
}

const listingCache = new TtlCache<{ brand: string; application: string; expires: string | null }[]>(12 * 3600 * 1000, 500);

/** Products whose Orange Book entry lists this US patent (paediatric listings ignored). */
export async function getOrangeBookListings(patent: string): Promise<{ brand: string; application: string; expires: string | null }[]> {
  const hit = listingCache.get(patent);
  if (hit) return hit;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const q = encodeURIComponent(`patents.patent_number:"${patent}"`);
    const res = await fetch(`${ORANGE_BOOK_API}?search=${q}&limit=100`, { signal: ctrl.signal, cache: "no-store" });
    if (res.status === 404) {
      listingCache.set(patent, []);
      return [];
    }
    if (!res.ok) throw new Error(`FDA answered HTTP ${res.status}.`);
    const j = (await res.json()) as { results: ObRecord[] };
    const out = new Map<string, { brand: string; application: string; expires: string | null }>();
    for (const r of j.results) {
      const p = r.products?.[0];
      if (!p) continue;
      const app = `${p.application_type === "A" ? "ANDA" : "NDA"} ${p.application_number ?? ""}`.trim();
      const exp = (r.patents ?? []).filter((x) => x.patent_number === patent).map((x) => x.expiration_date).sort().at(-1);
      const iso = exp && /^\d{8}$/.test(exp) ? `${exp.slice(0, 4)}-${exp.slice(4, 6)}-${exp.slice(6)}` : null;
      const brand = (p.brand_name ?? "—").toLowerCase().replace(/(^|[\s/-])\w/g, (m) => m.toUpperCase());
      out.set(`${brand}|${app}`, { brand, application: app, expires: iso });
    }
    const list = [...out.values()];
    listingCache.set(patent, list);
    return list;
  } finally {
    clearTimeout(timer);
  }
}
