import "server-only";
import { TtlCache } from "../epo/cache";
import { opsGet } from "../epo/client";
import { EpoError } from "../epo/errors";
import { FamilyParseError, parseFamilyXml, type PatentFamily } from "../epo/familyParser";
import type { NormalizedPatentNumber } from "../patentNumber";

const cache = new TtlCache<PatentFamily>(6 * 3600 * 1000, 100);

/** INPADOC extended family of an EP publication, with INPADOC legal events for every member. */
export async function getFamilyWithLegal(num: NormalizedPatentNumber): Promise<PatentFamily> {
  const hit = cache.get(num.epodoc);
  if (hit) return hit;
  const xml = (await opsGet(`/rest-services/family/publication/epodoc/${encodeURIComponent(num.epodoc)}/legal`, "application/xml")).body;
  let fam: PatentFamily;
  try {
    fam = parseFamilyXml(xml);
  } catch (e) {
    if (e instanceof FamilyParseError) {
      throw new EpoError("EPO_API_UNAVAILABLE", "The EPO returned family data that could not be interpreted.", 502, undefined, e.message);
    }
    throw e;
  }
  cache.set(num.epodoc, fam);
  return fam;
}
