import "server-only";
import { TtlCache } from "../epo/cache";
import { ClaimsParseError, parseClaimsXml } from "../epo/claimsParser";
import { opsGet } from "../epo/client";
import { EpoError } from "../epo/errors";
import type { NormalizedPatentNumber } from "../patentNumber";
import type { ClaimsDocument } from "../types";

/** Published claims never change: cache them for a day per server instance. */
const cache = new TtlCache<ClaimsDocument>(24 * 3600 * 1000, 300);

export const CLAIM_KINDS = ["A1", "A2", "B1", "B2", "B3", "B9"] as const;

/** OPS path of the claims of one EP publication (docdb format: EP.2962690.B1). */
export function claimsPath(num: NormalizedPatentNumber, kind: string): string {
  return `/rest-services/published-data/publication/docdb/${encodeURIComponent(`EP.${num.number}.${kind}`)}/claims`;
}

/**
 * Claims of one EP publication from the OPS published-data full-text service.
 * Full text exists for EP and WO publications; not every kind carries claims
 * (e.g. A3 = search report only).
 */
export async function getClaims(num: NormalizedPatentNumber, kind: string): Promise<ClaimsDocument> {
  const publicationNumber = `EP${num.number}${kind}`;
  const hit = cache.get(publicationNumber);
  if (hit) return hit;

  let xml: string;
  try {
    xml = (await opsGet(claimsPath(num, kind), "application/xml")).body;
  } catch (e) {
    if (e instanceof EpoError && e.code === "PATENT_NOT_FOUND") {
      throw new EpoError(
        "CLAIMS_NOT_AVAILABLE",
        `The EPO full-text service has no claims for ${publicationNumber}.`,
        404,
        undefined,
        e.details,
      );
    }
    throw e;
  }

  let parsed;
  try {
    parsed = parseClaimsXml(xml);
  } catch (e) {
    if (e instanceof ClaimsParseError) {
      throw new EpoError("EPO_API_UNAVAILABLE", "The EPO returned claims data that could not be interpreted.", 502, undefined, e.message);
    }
    throw e;
  }
  if (!parsed.sets.length) {
    throw new EpoError("CLAIMS_NOT_AVAILABLE", `The EPO full-text response for ${publicationNumber} contains no claims.`, 404);
  }
  const doc: ClaimsDocument = {
    publicationNumber,
    kind: parsed.kind ?? kind,
    sets: parsed.sets,
    retrievedAt: new Date().toISOString(),
    dataSource: "epo-ops",
  };
  cache.set(publicationNumber, doc);
  return doc;
}
