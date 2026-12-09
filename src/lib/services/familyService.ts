import "server-only";
import { TtlCache } from "../epo/cache";
import { opsGet } from "../epo/client";
import { EpoError } from "../epo/errors";
import { FamilyParseError, parseFamilyXml, type PatentFamily } from "../epo/familyParser";


const cache = new TtlCache<PatentFamily>(6 * 3600 * 1000, 100);

/** INPADOC extended family of a publication (EP, WO or national), with INPADOC legal events for every member. */
export async function getFamilyWithLegal(num: { epodoc: string }): Promise<PatentFamily> {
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

/** The EP publication of a family (granted B publication first), e.g. for a WO or national number. */
export function epOfFamily(fam: PatentFamily): string | null {
  const eps = fam.members.filter((m) => m.publication.country === "EP" && m.publication.docNumber);
  const granted = eps.find((m) => /^B/.test(m.publication.kind ?? ""));
  const m = granted ?? eps[0];
  return m ? `EP${m.publication.docNumber}` : null;
}
