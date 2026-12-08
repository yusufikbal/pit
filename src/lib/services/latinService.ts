import "server-only";
import { buildLatinResult, type LatinResult, type RegionId } from "../latin/buildLatin";
import type { NormalizedPatentNumber } from "../patentNumber";
import { getFamilyWithLegal } from "./familyService";

/** PIT Latin / PIT Canada: an EP patent's family members in a region, with their INPADOC legal status. */
export async function getRegion(num: NormalizedPatentNumber, region: RegionId = "latin"): Promise<LatinResult> {
  const fam = await getFamilyWithLegal(num);
  return buildLatinResult(fam, num.display, num.number, new Date(), region);
}
