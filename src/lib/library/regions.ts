import type { LatinApplication } from "../latin/buildLatin";
import type { UaeCheck } from "../gulf/ipdl";
import type { SpcCountry } from "../spc/fromLegal";
import type { NationalStatus } from "../epo/nationalStatus";

/** PCT route of a family: national phases can still be entered until `deadline` (30 months from priority). */
export interface PctInfo {
  wo: string | null;
  filingDate: string | null;
  priorityDate: string | null;
  /** Earliest priority (or PCT filing) + 30 months. */
  deadline: string | null;
}

/** US, Canadian and Latin American family members of one EP patent of a drug. */
export interface DrugRegionPatents {
  ep: string;
  us: LatinApplication[];
  canada: LatinApplication[];
  latin: LatinApplication[];
  /** Saudi Arabia (SA) and GCC Patent Office (GC) members; absent in copies made before it was added. */
  saudi?: LatinApplication[];
  /** What the UAE patent register was asked for this family; absent in older copies. */
  uae?: UaeCheck;
  /** Eastern European national members (PL … RU) and Eurasian (EA) members; absent in older copies. */
  east?: LatinApplication[];
  pct: PctInfo | null;
  /** Filing date of the EP patent itself (its term ends 20 years later). */
  epFiling: string | null;
  /** Publication date of the EP grant (B publication); null when no grant is published in the family data. */
  epGrant?: string | null;
  /** Status of the granted EP patent in designated countries PIT follows (TR), from INPADOC PGFP / PG25. */
  national?: Record<string, NationalStatus>;
  /** Last issue of INPI Brazil's gazette in PIT's index; null when the index could not be read. */
  inpi?: { issue: number; asOf: string } | null;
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
