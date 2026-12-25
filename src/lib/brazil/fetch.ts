import "server-only";
import { readRaw, writeRaw } from "../library/store";
import { anvisaCollector, AnvisaDecoder, CsvStream, registrationsCollector, type BrProducts, type BrRegistrations } from "./anvisa";
import { download } from "./inpiStore";

export const ANVISA_MEDICINES_CSV = "https://dados.anvisa.gov.br/dados/DADOS_ABERTOS_MEDICAMENTOS.csv";
/** Every registration with its reference product and form code: 115 MB, read in the background only. */
export const ANVISA_REGISTRATIONS_CSV = "https://dados.anvisa.gov.br/dados/CONSULTAS/PRODUTOS/TA_CONSULTA_MEDICAMENTOS.CSV";
const COPY = "anvisa-products-2.json";
const FRESH = 7 * 24 * 3600 * 1000;
const MEMORY = 12 * 3600 * 1000;

let cache: { at: number; data: BrProducts } | null = null;
let inflight: Promise<BrProducts | null> | null = null;

/** Streams an ANVISA CSV row by row; returns the file's date. */
async function stream(url: string, onRow: (r: string[]) => void, limit: number): Promise<string | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), limit);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const modified = res.headers.get("last-modified");
    const csv = new CsvStream(onRow);
    const decoder = new AnvisaDecoder();
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      csv.push(decoder.decode(value));
    }
    csv.push(decoder.decode());
    csv.end();
    return modified ? new Date(modified).toISOString().slice(0, 10) : null;
  } finally {
    clearTimeout(timer);
  }
}

/** Reads the ANVISA file (~45 MB) and keeps only what PIT needs. */
async function live(): Promise<BrProducts> {
  const collect = anvisaCollector();
  const asOf = await stream(ANVISA_MEDICINES_CSV, (r) => collect.row(r), 55_000);
  if (collect.products.length < 10_000) throw new Error(`Only ${collect.products.length} medicines read`);
  return { asOf, source: "live", products: collect.products };
}

const REG_COPY = "anvisa-registrations.json";
type StoredRegistrations = BrRegistrations & { retrievedAt?: string };
let regs: { at: number; value: StoredRegistrations } | null = null;
let refreshing = false;

/** Reference products and form codes: PIT's copy, else the first edition kept on the branch "inpi-data". */
export async function getBrRegistrations(): Promise<BrRegistrations | null> {
  if (regs && Date.now() - regs.at < MEMORY) return regs.value;
  const body = (await readRaw(REG_COPY).catch(() => null)) ?? (await download("anvisa/registrations.json").catch(() => null));
  if (body) regs = { at: Date.now(), value: JSON.parse(body) as StoredRegistrations };
  return regs?.value ?? null;
}

/** Whether the copy is missing or older than a week. */
export const registrationsDue = () => !refreshing && (!regs?.value.retrievedAt || Date.now() - Date.parse(regs.value.retrievedAt) > FRESH);

/** Reads ANVISA's file again (after a response, see /api/br-products); a failed run keeps the copy. */
export async function refreshRegistrations(): Promise<void> {
  if (refreshing) return;
  refreshing = true;
  try {
    const collect = registrationsCollector();
    await stream(ANVISA_REGISTRATIONS_CSV, (r) => collect.row(r), 45_000);
    const n = Object.keys(collect.out.regs).length;
    if (n < 5000) throw new Error(`Only ${n} registrations read`);
    const value: StoredRegistrations = { ...collect.out, retrievedAt: new Date().toISOString() };
    regs = { at: Date.now(), value };
    await writeRaw(REG_COPY, JSON.stringify(value));
  } catch (e) {
    console.warn("[PIT] ANVISA registrations not refreshed", (e as Error).message);
  } finally {
    refreshing = false;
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
