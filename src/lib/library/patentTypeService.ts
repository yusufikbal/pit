import "server-only";
import { EpoError } from "../epo/errors";
import { normalizePatentNumber } from "../patentNumber";
import { persistent } from "../persistentCache";
import { getClaims } from "../services/claimsService";
import type { LibraryRecord } from "./model";
import { claimExcerpt, claimType, type PatentTypeInfo } from "./patentType";

/**
 * Kept for 14 days, "no full text" included: one claims request per patent and fortnight, however
 * often its pages are opened. EPO errors (quota, throttling, outage) are not kept.
 */
const KEEP = 14 * 24 * 3600;
/** Granted (B) publications first: their claims are what is in force. B3 / A2 are rare: not tried. */
const KINDS = ["B1", "B2", "A1"];

/** Claim 1 of an EP patent and the type it reads as. */
export async function getPatentType(ep: string): Promise<PatentTypeInfo> {
  let num;
  try {
    num = normalizePatentNumber(ep);
  } catch {
    return { ep, type: "unknown", publication: null, claim: null, note: "Not an EP number." };
  }
  const own = /([AB]\d)$/.exec(ep.replace(/\s+/g, "").toUpperCase())?.[1];
  const kinds = own ? [own, ...KINDS.filter((k) => k !== own)] : KINDS;
  try {
    return await persistent(["patent-type-v2", num.number], KEEP, async (): Promise<PatentTypeInfo> => {
      for (const kind of kinds) {
        try {
          const doc = await getClaims(num, kind);
          const first = doc.set.claims.find((c) => c.number === 1) ?? doc.set.claims[0];
          if (!first?.text) continue;
          return { ep, type: claimType(first.text), publication: doc.publicationNumber, claim: claimExcerpt(first.text) } satisfies PatentTypeInfo;
        } catch (e) {
          if (e instanceof EpoError && (e.code === "CLAIMS_NOT_AVAILABLE" || e.code === "PATENT_NOT_FOUND")) continue;
          throw e;
        }
      }
      return { ep, type: "unknown", publication: null, claim: null, note: "The EPO has no full-text claims for this patent." };
    });
  } catch (e) {
    const note = e instanceof EpoError ? e.message : "Claims not retrieved.";
    if (!(e instanceof EpoError)) console.warn("[PIT] patent type", ep, (e as Error).message);
    return { ep, type: "unknown", publication: null, claim: null, note };
  }
}

/** Several EP numbers, three at a time, in the order given. */
export async function getPatentTypes(eps: string[]): Promise<PatentTypeInfo[]> {
  const out: PatentTypeInfo[] = new Array(eps.length);
  let next = 0;
  async function worker() {
    while (next < eps.length) {
      const i = next++;
      out[i] = await getPatentType(eps[i]);
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return out;
}

/** Types of every EP patent a library record names. */
export async function recordPatentTypes(r: LibraryRecord): Promise<PatentTypeInfo[]> {
  return getPatentTypes([...new Set(r.patents.map((p) => p.ep).filter((x): x is string => !!x))].slice(0, 20));
}
