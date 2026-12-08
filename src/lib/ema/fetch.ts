import "server-only";
import { readXlsx } from "../library/xlsx";
import { EMA_MEDICINES_URL, parseEmaRows, type EmaData } from "./medicines";

/** EMA updates the report daily; one copy per server instance for 12 hours. */
const TTL = 12 * 3600 * 1000;
let cache: { at: number; data: EmaData } | null = null;
let inflight: Promise<EmaData> | null = null;

export async function getEmaMedicines(): Promise<EmaData> {
  if (cache && Date.now() - cache.at < TTL) return cache.data;
  if (inflight) return inflight;
  inflight = (async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30_000);
    try {
      const res = await fetch(EMA_MEDICINES_URL, { signal: ctrl.signal, cache: "no-store" });
      if (!res.ok) throw new Error(`EMA answered HTTP ${res.status}.`);
      const data = parseEmaRows(readXlsx(new Uint8Array(await res.arrayBuffer())).rows);
      cache = { at: Date.now(), data };
      return data;
    } finally {
      clearTimeout(timer);
      inflight = null;
    }
  })();
  return inflight;
}
