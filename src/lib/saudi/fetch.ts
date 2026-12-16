import "server-only";
import { readRaw, writeRaw } from "../library/store";
import { readXlsx } from "../library/xlsx";
import { parseSfdaRows, type SaProduct } from "./sfda";

export const SFDA_OPEN_DATA = "https://www.sfda.gov.sa/ar/open-data";
const COPY = "sfda-products.json";
const FRESH = 7 * 24 * 3600 * 1000;
const MEMORY = 12 * 3600 * 1000;

export interface SaProducts {
  /** Edition named in the files ("2023"), and the upload folder date. */
  edition: string | null;
  files: string[];
  source: "live" | "copy";
  products: SaProduct[];
}

let cache: { at: number; data: SaProducts } | null = null;
let inflight: Promise<SaProducts | null> | null = null;

async function get(url: string, ms: number) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: "no-store", headers: { "User-Agent": "Mozilla/5.0 (PIT)" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  } finally {
    clearTimeout(timer);
  }
}

/** The human-medicine lists linked from SFDA's open data pages (local and imported), newest per kind. */
async function live(): Promise<SaProducts> {
  const links = new Map<"local" | "import", string>();
  for (let page = 0; page < 5 && links.size < 2; page++) {
    const html = await (await get(`${SFDA_OPEN_DATA}?page=${page}`, 20_000)).text();
    for (const m of html.matchAll(/href="(\/sites\/default\/files\/[^"]+\.xlsx)"/g)) {
      const path = decodeURIComponent(m[1]);
      if (!/الأدوية-البشرية/.test(path)) continue;
      const kind = /الغير-محلية/.test(path) ? "import" : "local";
      if (!links.has(kind)) links.set(kind, `https://www.sfda.gov.sa${m[1]}`);
    }
  }
  if (!links.size) throw new Error("No human-medicine list found on the SFDA open data pages");
  const products: SaProduct[] = [];
  for (const [kind, url] of links) {
    const buf = new Uint8Array(await (await get(url, 45_000)).arrayBuffer());
    products.push(...parseSfdaRows(readXlsx(buf).rows, kind));
  }
  if (products.length < 1000) throw new Error(`Only ${products.length} products read`);
  const edition = [...links.values()].map((u) => /(20\d\d)%D9%85|(20\d\d)م/.exec(decodeURIComponent(u))?.[0]?.replace(/\D/g, "")).find(Boolean) ?? null;
  return { edition, files: [...links.values()], source: "live", products };
}

/** SFDA registered human medicines: PIT's copy when less than a week old, else the open data files. */
export async function getSaProducts(): Promise<SaProducts | null> {
  if (cache && Date.now() - cache.at < MEMORY) return cache.data;
  if (inflight) return inflight;
  inflight = (async () => {
    let copy: (SaProducts & { retrievedAt?: string }) | null = null;
    try {
      const raw = await readRaw(COPY);
      copy = raw ? (JSON.parse(raw) as SaProducts & { retrievedAt?: string }) : null;
    } catch {
      copy = null;
    }
    let data: SaProducts | null = copy ? { ...copy, source: "copy" } : null;
    const age = copy?.retrievedAt ? Date.now() - Date.parse(copy.retrievedAt) : Infinity;
    if (age > FRESH) {
      try {
        const fresh = await live();
        data = fresh;
        await writeRaw(COPY, JSON.stringify({ ...fresh, retrievedAt: new Date().toISOString() })).catch(() => undefined);
      } catch (e) {
        console.warn("[PIT] SFDA open data not read; using the stored copy", (e as Error).message);
      }
    } else if (data) data = { ...data, source: "live" };
    if (data) cache = { at: Date.now(), data };
    inflight = null;
    return data;
  })();
  return inflight;
}
