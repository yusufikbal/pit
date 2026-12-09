import "server-only";
import { readXlsx } from "../library/xlsx";
import { EMA_ORPHAN_URL, parseOrphanRows, type OrphanDesignation } from "./orphan";

const TTL = 12 * 3600 * 1000;
let cache: { at: number; data: OrphanDesignation[] } | null = null;
let inflight: Promise<OrphanDesignation[]> | null = null;

/** EMA orphan designations, one copy per server instance for 12 hours. */
export async function getOrphanDesignations(): Promise<OrphanDesignation[]> {
  if (cache && Date.now() - cache.at < TTL) return cache.data;
  if (inflight) return inflight;
  inflight = (async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30_000);
    try {
      const res = await fetch(EMA_ORPHAN_URL, { signal: ctrl.signal, cache: "no-store" });
      if (!res.ok) throw new Error(`EMA answered HTTP ${res.status}.`);
      const data = parseOrphanRows(readXlsx(new Uint8Array(await res.arrayBuffer())).rows);
      cache = { at: Date.now(), data };
      return data;
    } finally {
      clearTimeout(timer);
      inflight = null;
    }
  })();
  return inflight;
}
