import type { LatinApplication } from "../latin/buildLatin";
import type { SpcCountry } from "../spc/fromLegal";

/** Canadian and Latin American family members of one EP patent of a drug. */
export interface DrugRegionPatents {
  ep: string;
  canada: LatinApplication[];
  latin: LatinApplication[];
  /** Countries with a granted SPC (INPADOC legal events). */
  spc: SpcCountry[];
  error: string | null;
}

/** Latest term end among granted applications (direct counterparts unless none). */
export function latestGrantedTerm(apps: LatinApplication[]): { date: string; app: LatinApplication } | null {
  let best: { date: string; app: LatinApplication } | null = null;
  for (const a of apps) {
    if (a.status.code !== "granted" || !a.termEnd) continue;
    if (!best || a.termEnd > best.date) best = { date: a.termEnd, app: a };
  }
  return best;
}
