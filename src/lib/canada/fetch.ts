import "server-only";
import snapshot from "./snapshot.json";
import {
  HC_CSP_URL,
  HC_RICD_URL,
  pageModified,
  parseCspHtml,
  parseInnovativeDrugsHtml,
  validRegisters,
  type CspEntry,
  type HcRegisters,
  type InnovativeDrug,
} from "./register";

const TTL = 12 * 3600 * 1000;
let cache: { at: number; data: HcRegisters } | null = null;
let inflight: Promise<HcRegisters> | null = null;

export const HC_SNAPSHOT: HcRegisters = {
  innovativeDrugs: { asOf: snapshot.innovativeDrugs.asOf, rows: snapshot.innovativeDrugs.rows as InnovativeDrug[] },
  csp: { asOf: snapshot.csp.asOf, rows: snapshot.csp.rows as CspEntry[] },
  source: "snapshot",
  retrievedAt: null,
};

async function page(url: string): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20_000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: "no-store", headers: { Accept: "text/html" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

/** Health Canada registers (human use): read from canada.ca, or the shipped snapshot if that fails. */
export async function getHealthCanadaRegisters(): Promise<HcRegisters> {
  if (cache && Date.now() - cache.at < TTL) return cache.data;
  if (inflight) return inflight;
  inflight = (async () => {
    let data = HC_SNAPSHOT;
    try {
      const [ricdHtml, cspHtml] = await Promise.all([page(HC_RICD_URL), page(HC_CSP_URL)]);
      const ricd = parseInnovativeDrugsHtml(ricdHtml);
      const csp = parseCspHtml(cspHtml);
      if (validRegisters(ricd, csp)) {
        data = {
          innovativeDrugs: { asOf: pageModified(ricdHtml), rows: ricd },
          csp: { asOf: pageModified(cspHtml), rows: csp },
          source: "live",
          retrievedAt: new Date().toISOString(),
        };
      } else console.warn(`[PIT] Health Canada pages not readable (${ricd.length} / ${csp.length} rows); using the snapshot`);
    } catch (e) {
      console.warn("[PIT] Health Canada registers: using the snapshot", (e as Error).message);
    } finally {
      inflight = null;
    }
    cache = { at: Date.now(), data };
    return data;
  })();
  return inflight;
}
