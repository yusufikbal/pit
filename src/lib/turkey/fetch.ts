import "server-only";
import { readRaw, writeRaw } from "../library/store";
import { readXlsx } from "../library/xlsx";
import { parseTitckRows, type TrProducts } from "./titck";

/** TİTCK page that lists the weekly "Ruhsatlı Ürünler Listesi" Excel files, newest first. */
export const TITCK_LIST_PAGE = "https://www.titck.gov.tr/dinamikmodul/85";
const COPY = "titck-products.json";
const FRESH = 3 * 24 * 3600 * 1000;
const MEMORY = 12 * 3600 * 1000;

let cache: { at: number; data: TrProducts } | null = null;
let inflight: Promise<TrProducts | null> | null = null;

async function get(url: string, ms: number): Promise<Response> {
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

/** The newest list from titck.gov.tr: the first .xlsx link on the page (served from the www host). */
async function live(): Promise<TrProducts> {
  const html = await (await get(TITCK_LIST_PAGE, 20_000)).text();
  const href = /href="(https?:\/\/(?:www\.)?titck\.gov\.tr\/storage\/[^"]*Ruhsatl[^"]*\.xlsx)"/i.exec(html)?.[1];
  if (!href) throw new Error("No list file on the TİTCK page");
  const url = href.replace(/^https?:\/\/titck\.gov\.tr/i, "https://www.titck.gov.tr");
  const buf = new Uint8Array(await (await get(url, 45_000)).arrayBuffer());
  const products = parseTitckRows(readXlsx(buf).rows);
  if (products.length < 5000) throw new Error(`Only ${products.length} products read`);
  const d = /(\d{2})\.(\d{2})\.(\d{4})_/.exec(url);
  return { asOf: d ? `${d[3]}-${d[2]}-${d[1]}` : null, source: "live", products };
}

/**
 * Licensed products in Türkiye: PIT's stored copy when it is less than three days old, else the
 * newest list from TİTCK (then stored); the older copy when TİTCK cannot be read.
 */
export async function getTrProducts(): Promise<TrProducts | null> {
  if (cache && Date.now() - cache.at < MEMORY) return cache.data;
  if (inflight) return inflight;
  inflight = (async () => {
    let copy: (TrProducts & { retrievedAt?: string }) | null = null;
    try {
      const raw = await readRaw(COPY);
      copy = raw ? (JSON.parse(raw) as TrProducts & { retrievedAt?: string }) : null;
    } catch {
      copy = null;
    }
    let data: TrProducts | null = copy ? { ...copy, source: "copy" } : null;
    const age = copy?.retrievedAt ? Date.now() - Date.parse(copy.retrievedAt) : Infinity;
    if (age > FRESH) {
      try {
        const fresh = await live();
        data = fresh;
        await writeRaw(COPY, JSON.stringify({ ...fresh, retrievedAt: new Date().toISOString() })).catch((e) =>
          console.warn("[PIT] TİTCK list not stored", (e as Error).message),
        );
      } catch (e) {
        console.warn("[PIT] TİTCK list not read; using the stored copy", (e as Error).message);
      }
    } else if (data) data = { ...data, source: "live" };
    if (data) cache = { at: Date.now(), data };
    inflight = null;
    return data;
  })();
  return inflight;
}
