import "server-only";
import { readRaw, writeRaw } from "../library/store";
import { CsvStream } from "./anvisa";
import { CMED_CSV, cmedCollector, type CmedIndex } from "./cmed";

const COPY = "cmed-presentations.json";
const FRESH = 7 * 24 * 3600 * 1000;
const MEMORY = 12 * 3600 * 1000;

export interface Cmed {
  asOf: string | null;
  source: "live" | "copy";
  index: CmedIndex;
}

let cache: { at: number; data: Cmed } | null = null;
let inflight: Promise<Cmed | null> | null = null;

/** Streams the CMED list (Latin-1, ~17 MB) into a registration → presentations index. */
async function live(): Promise<Cmed> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 50_000);
  try {
    const res = await fetch(CMED_CSV, { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const modified = res.headers.get("last-modified");
    const collect = cmedCollector();
    const csv = new CsvStream((r) => collect.row(r));
    const decoder = new TextDecoder("latin1");
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      csv.push(decoder.decode(value, { stream: true }));
    }
    csv.push(decoder.decode());
    csv.end();
    const n = Object.keys(collect.index).length;
    if (n < 3000) throw new Error(`Only ${n} registrations read`);
    return { asOf: modified ? new Date(modified).toISOString().slice(0, 10) : null, source: "live", index: collect.index };
  } finally {
    clearTimeout(timer);
  }
}

/** CMED presentations per ANVISA registration: PIT's copy when less than a week old, else the file. */
export async function getCmed(): Promise<Cmed | null> {
  if (cache && Date.now() - cache.at < MEMORY) return cache.data;
  if (inflight) return inflight;
  inflight = (async () => {
    let copy: (Cmed & { retrievedAt?: string }) | null = null;
    try {
      const raw = await readRaw(COPY);
      copy = raw ? (JSON.parse(raw) as Cmed & { retrievedAt?: string }) : null;
    } catch {
      copy = null;
    }
    let data: Cmed | null = copy ? { ...copy, source: "copy" } : null;
    const age = copy?.retrievedAt ? Date.now() - Date.parse(copy.retrievedAt) : Infinity;
    if (age > FRESH) {
      try {
        const fresh = await live();
        data = fresh;
        await writeRaw(COPY, JSON.stringify({ ...fresh, retrievedAt: new Date().toISOString() })).catch(() => undefined);
      } catch (e) {
        console.warn("[PIT] CMED list not read; using the stored copy", (e as Error).message);
      }
    } else if (data) data = { ...data, source: "live" };
    if (data) cache = { at: Date.now(), data };
    inflight = null;
    return data;
  })();
  return inflight;
}
