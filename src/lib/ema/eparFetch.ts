import "server-only";
import { persistent } from "../persistentCache";
import { EPAR_URL, parseEparType, type EparType } from "./epar";

/** The EPAR overview's legal type, cached for 30 days; null when the page cannot be read. */
export async function getEparType(url: string): Promise<EparType | null> {
  if (!EPAR_URL.test(url)) return null;
  try {
    return await persistent(["epar-type-v1", url], 30 * 24 * 3600, async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20_000);
      try {
        const res = await fetch(url, { signal: ctrl.signal, cache: "no-store", headers: { "User-Agent": "PITdata research (pitdata.vercel.app)" } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return parseEparType(await res.text(), url);
      } finally {
        clearTimeout(timer);
      }
    });
  } catch (e) {
    console.warn("[PIT] EPAR not read", url, (e as Error).message);
    return null;
  }
}
