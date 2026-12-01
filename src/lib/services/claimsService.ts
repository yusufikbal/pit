import "server-only";
import { TtlCache } from "../epo/cache";
import { ClaimsParseError, englishOrFirst, parseClaimsXml } from "../epo/claimsParser";
import { opsGet, opsGetBinary } from "../epo/client";
import { EpoError } from "../epo/errors";
import { parseImageInquiry, type DocumentPages } from "../epo/imageInquiryParser";
import { tiffToPng } from "../epo/tiffToPng";
import type { NormalizedPatentNumber } from "../patentNumber";
import type { ClaimsDocument } from "../types";

const DAY = 24 * 3600 * 1000;
/** Published documents never change: cache them for a day per server instance. */
const claimsCache = new TtlCache<ClaimsDocument>(DAY, 300);
const pagesCache = new TtlCache<DocumentPages | null>(DAY, 300);
const imageCache = new TtlCache<{ body: Buffer; type: string }>(DAY, 60);

export const CLAIM_KINDS = ["A1", "A2", "B1", "B2", "B3", "B9"] as const;

const docdb = (num: NormalizedPatentNumber, kind: string) => encodeURIComponent(`EP.${num.number}.${kind}`);

/** OPS path of the claims of one EP publication (docdb format: EP.2962690.B1). */
export function claimsPath(num: NormalizedPatentNumber, kind: string): string {
  return `/rest-services/published-data/publication/docdb/${docdb(num, kind)}/claims`;
}

function notAvailable(e: unknown, what: string): never {
  if (e instanceof EpoError && e.code === "PATENT_NOT_FOUND") {
    throw new EpoError("CLAIMS_NOT_AVAILABLE", `The EPO has no ${what}.`, 404, undefined, e.details);
  }
  throw e;
}

/** Raw claims XML (no cache). */
export async function fetchClaimsXml(num: NormalizedPatentNumber, kind: string): Promise<string> {
  try {
    return (await opsGet(claimsPath(num, kind), "application/xml")).body;
  } catch (e) {
    notAvailable(e, `full-text claims for EP${num.number}${kind}`);
  }
}

/**
 * English claims of one EP publication from the OPS published-data full-text
 * service. B publications carry EN/DE/FR; only English is passed on. Without
 * an English text (A publication in German or French), the published
 * language is returned.
 */
export async function getClaims(num: NormalizedPatentNumber, kind: string): Promise<ClaimsDocument> {
  const publicationNumber = `EP${num.number}${kind}`;
  const hit = claimsCache.get(publicationNumber);
  if (hit) return hit;

  const xml = await fetchClaimsXml(num, kind);
  let parsed;
  try {
    parsed = parseClaimsXml(xml);
  } catch (e) {
    if (e instanceof ClaimsParseError) {
      throw new EpoError("EPO_API_UNAVAILABLE", "The EPO returned claims data that could not be interpreted.", 502, undefined, e.message);
    }
    throw e;
  }
  const set = englishOrFirst(parsed.sets);
  if (!set) {
    throw new EpoError("CLAIMS_NOT_AVAILABLE", `The EPO full-text response for ${publicationNumber} contains no claims.`, 404);
  }
  const doc: ClaimsDocument = {
    publicationNumber,
    kind: parsed.kind ?? kind,
    set,
    availableLanguages: parsed.sets.map((s) => s.lang),
    retrievedAt: new Date().toISOString(),
    dataSource: "epo-ops",
  };
  claimsCache.set(publicationNumber, doc);
  return doc;
}

/** Page layout of the original document (OPS images inquiry); null if OPS has no full document. */
export async function getDocumentPages(num: NormalizedPatentNumber, kind: string): Promise<DocumentPages | null> {
  const key = `EP${num.number}${kind}`;
  const hit = pagesCache.get(key);
  if (hit !== undefined) return hit;
  let xml: string;
  try {
    xml = (await opsGet(`/rest-services/published-data/publication/docdb/${docdb(num, kind)}/images`, "application/xml")).body;
  } catch (e) {
    if (e instanceof EpoError && e.code === "PATENT_NOT_FOUND") {
      pagesCache.set(key, null);
      return null;
    }
    throw e;
  }
  const pages = parseImageInquiry(xml, kind);
  pagesCache.set(key, pages);
  return pages;
}

/**
 * One page of the original publication as an image. OPS delivers pages as
 * TIFF or PDF; TIFF is converted to PNG so that every browser can show it.
 * `format: "pdf"` passes the PDF page through instead.
 */
export async function getPageImage(
  num: NormalizedPatentNumber,
  kind: string,
  page: number,
  format: "png" | "pdf" = "png",
): Promise<{ body: Buffer; type: string }> {
  const key = `EP${num.number}${kind}#${page}.${format}`;
  const hit = imageCache.get(key);
  if (hit) return hit;
  const path = `/rest-services/published-data/images/EP/${num.number}/${kind}/fullimage?Range=${page}`;
  let out: { body: Buffer; type: string };
  try {
    if (format === "pdf") {
      const r = await opsGetBinary(path, "application/pdf");
      out = { body: r.body, type: "application/pdf" };
    } else {
      const r = await opsGetBinary(path, "application/tiff");
      out = { body: tiffToPng(r.body), type: "image/png" };
    }
  } catch (e) {
    if (e instanceof EpoError) notAvailable(e, `page ${page} of EP${num.number}${kind}`);
    throw new EpoError("EPO_API_UNAVAILABLE", "The page image could not be converted.", 502, undefined, (e as Error).message);
  }
  imageCache.set(key, out);
  return out;
}
