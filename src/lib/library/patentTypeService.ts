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
const MAX_CLAIM = 700;

/** The independent claims as kept in the cache (text, not the type: a better reader applies at once). */
interface ClaimsRead {
  publication: string | null;
  claims: { number: number; text: string }[];
}

/**
 * The type from the independent claims: the compound when any independent claim claims it (a
 * molecule patent often also claims compositions and uses); otherwise what claim 1 claims.
 */
export function typeFromClaims(ep: string, read: ClaimsRead): PatentTypeInfo {
  if (!read.claims.length) return { ep, type: "unknown", publication: null, claim: null, note: "The EPO has no full-text claims for this patent." };
  const types = read.claims.map((c) => claimType(c.text));
  const categories = [...new Set(types)];
  const first = read.claims[0];
  return {
    ep,
    type: categories.includes("compound") ? "compound" : types[0],
    publication: read.publication,
    claim: claimExcerpt((categories.includes("compound") ? read.claims[types.indexOf("compound")] : first).text),
    categories,
    basis: `${read.claims.length} independent claim${read.claims.length === 1 ? "" : "s"} of ${read.publication}`,
  };
}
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
    const read = await persistent(["patent-claims-v3", num.number], KEEP, async (): Promise<ClaimsRead> => {
      for (const kind of kinds) {
        try {
          const doc = await getClaims(num, kind);
          const independent = doc.set.claims.filter((c) => c.independent && c.text);
          const list = (independent.length ? independent : doc.set.claims.slice(0, 1)).slice(0, 12);
          if (!list.length) continue;
          return { publication: doc.publicationNumber, claims: list.map((c) => ({ number: c.number, text: c.text.slice(0, MAX_CLAIM) })) };
        } catch (e) {
          if (e instanceof EpoError && (e.code === "CLAIMS_NOT_AVAILABLE" || e.code === "PATENT_NOT_FOUND")) continue;
          throw e;
        }
      }
      return { publication: null, claims: [] };
    });
    return typeFromClaims(ep, read);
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
