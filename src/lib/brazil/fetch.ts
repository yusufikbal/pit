import "server-only";
import { readRaw, writeRaw } from "../library/store";
import { anvisaCollector, CsvStream, type BrProducts } from "./anvisa";

export const ANVISA_MEDICINES_CSV = "https://dados.anvisa.gov.br/dados/DADOS_ABERTOS_MEDICAMENTOS.csv";
const COPY = "anvisa-products.json";
const FRESH = 7 * 24 * 3600 * 1000;
const MEMORY = 12 * 3600 * 1000;

let cache: { at: number; data: BrProducts } | null = null;
let inflight: Promise<BrProducts | null> | null = null;

/** Streams the ANVISA file (Latin-1, ~45 MB) and keeps only what PIT needs. */
async function live(): Promise<BrProducts> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 55_000);
  try {
    const res = await fetch(ANVISA_MEDICINES_CSV, { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const modified = res.headers.get("last-modified");
    const collect = anvisaCollector();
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
    if (collect.products.length < 10_000) throw new Error(`Only ${collect.products.length} medicines read`);
    return { asOf: modified ? new Date(modified).toISOString().slice(0, 10) : null, source: "live", products: collect.products };
  } finally {
    clearTimeout(timer);
  }
}

/** Medicines registered in Brazil: PIT's copy when less than a week old, else ANVISA's file (then stored). */
export async function getBrProducts(): Promise<BrProducts | null> {
  if (cache && Date.now() - cache.at < MEMORY) return cache.data;
  if (inflight) return inflight;
  inflight = (async () => {
    let copy: (BrProducts & { retrievedAt?: string }) | null = null;
    try {
      const raw = await readRaw(COPY);
      copy = raw ? (JSON.parse(raw) as BrProducts & { retrievedAt?: string }) : null;
    } catch {
      copy = null;
    }
    let data: BrProducts | null = copy ? { ...copy, source: "copy" } : null;
    const age = copy?.retrievedAt ? Date.now() - Date.parse(copy.retrievedAt) : Infinity;
    if (age > FRESH) {
      try {
        const fresh = await live();
        data = fresh;
        await writeRaw(COPY, JSON.stringify({ ...fresh, retrievedAt: new Date().toISOString() })).catch((e) =>
          console.warn("[PIT] ANVISA list not stored", (e as Error).message),
        );
      } catch (e) {
        console.warn("[PIT] ANVISA list not read; using the stored copy", (e as Error).message);
      }
    } else if (data) data = { ...data, source: "live" };
    if (data) cache = { at: Date.now(), data };
    inflight = null;
    return data;
  })();
  return inflight;
}
