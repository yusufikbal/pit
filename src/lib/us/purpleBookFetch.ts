import "server-only";
import { readRaw, writeRaw } from "../library/store";
import { latestDownload, parsePurpleBook, PURPLE_BOOK_DOWNLOADS, type PurpleBook } from "./purpleBook";

const COPY = "purple-book.json";
const FRESH = 7 * 24 * 3600 * 1000;
const MEMORY = 12 * 3600 * 1000;

let cache: { at: number; data: PurpleBook } | null = null;
let inflight: Promise<PurpleBook | null> | null = null;

async function get(url: string, ms: number) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: "no-store", headers: { "User-Agent": "PITdata research (pitdata.vercel.app)" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function live(): Promise<PurpleBook> {
  const file = latestDownload(await (await get(PURPLE_BOOK_DOWNLOADS, 20_000)).text());
  if (!file) throw new Error("No monthly file linked on the Purple Book downloads page");
  const { edition, products } = parsePurpleBook(await (await get(file, 45_000)).text());
  if (products.length < 300) throw new Error(`Only ${products.length} biologics read`);
  return { edition, file, source: "live", products };
}

/** The Purple Book: PIT's copy when less than a week old, else FDA's newest monthly file. */
export async function getPurpleBook(): Promise<PurpleBook | null> {
  if (cache && Date.now() - cache.at < MEMORY) return cache.data;
  if (inflight) return inflight;
  inflight = (async () => {
    let copy: (PurpleBook & { retrievedAt?: string }) | null = null;
    try {
      const raw = await readRaw(COPY);
      copy = raw ? (JSON.parse(raw) as PurpleBook & { retrievedAt?: string }) : null;
    } catch {
      copy = null;
    }
    let data: PurpleBook | null = copy ? { ...copy, source: "copy" } : null;
    const age = copy?.retrievedAt ? Date.now() - Date.parse(copy.retrievedAt) : Infinity;
    if (age > FRESH) {
      try {
        const fresh = await live();
        data = fresh;
        await writeRaw(COPY, JSON.stringify({ ...fresh, retrievedAt: new Date().toISOString() })).catch(() => undefined);
      } catch (e) {
        console.warn("[PIT] Purple Book not read; using the stored copy", (e as Error).message);
      }
    } else if (data) data = { ...data, source: "live" };
    if (data) cache = { at: Date.now(), data };
    inflight = null;
    return data;
  })();
  return inflight;
}
