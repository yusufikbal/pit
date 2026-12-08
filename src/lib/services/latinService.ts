import "server-only";
import { buildLatinResult, type LatinResult } from "../latin/buildLatin";
import type { NormalizedPatentNumber } from "../patentNumber";
import { getFamilyWithLegal } from "./familyService";

/** PIT Latin: Latin American counterparts of an EP patent with their INPADOC legal status. */
export async function getLatin(num: NormalizedPatentNumber): Promise<LatinResult> {
  const fam = await getFamilyWithLegal(num);
  return buildLatinResult(fam, num.display, num.number);
}
