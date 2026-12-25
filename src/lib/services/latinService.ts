import "server-only";
import { buildLatinResult, type LatinResult, type RegionId } from "../latin/buildLatin";
import type { PublicationNumber } from "../patentNumber";
import { getOrangeBookListings } from "../us/fetch";
import { getFamilyWithLegal, woOfPct } from "./familyService";
import type { PatentFamily } from "../epo/familyParser";
import { withBrazil } from "../brazil/inpiStore";

/** The searched publication inside its family (anchor for direct / related counterparts); a PCT application: its WO publication. */
export function anchorOf(num: Pick<PublicationNumber, "country" | "number" | "type">, fam?: PatentFamily) {
  if (num.type === "application" && fam) return woOfPct(fam, num) ?? { country: "WO", docNumber: "" };
  return { country: num.country, docNumber: num.number };
}

/** PIT Latin / Canada / US: a publication's family members in a region, with their INPADOC legal status. */
export async function getRegion(num: PublicationNumber, region: RegionId = "latin"): Promise<LatinResult> {
  const read = await getFamilyWithLegal(num);
  const fam = region === "latin" ? await withBrazil(read) : read;
  const result = buildLatinResult(fam, num.display, anchorOf(num, fam), new Date(), region);
  if (region === "us") await addOrangeBook(result);
  return result;
}

/** US members: Orange Book listings (approved products that list the patent), for granted patents. */
export async function addOrangeBook(result: LatinResult): Promise<void> {
  const apps = [...result.direct, ...result.related].filter((a) => a.country === "US" && a.status.code === "granted").slice(0, 12);
  await Promise.all(
    apps.map(async (a) => {
      const grant = a.publications.filter((p) => /^(B\d?|E\d?|A)$/.test(p.kind ?? "")).at(-1);
      const number = grant?.number.replace(/^US/, "").replace(/[A-Z]\d?$/, "");
      if (!number) return;
      try {
        a.orangeBook = await getOrangeBookListings(number);
      } catch {
        a.orangeBook = undefined;
      }
    }),
  );
}
