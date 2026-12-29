/**
 * Patents of the GCC Patent Office found so far. The office took applications until 6 January 2021;
 * its patents stay valid in all six member states (UAE and Saudi Arabia included) for 20 years from
 * filing. gccpo.org refuses automated access, so PIT does not read it: these entries were found as
 * excerpts of the Patent Gazette in public search results and must be confirmed at the office. A
 * family that is not listed here is NOT known to be free of a GCC patent.
 */
import type { DocRef, FamilyMember, PatentFamily } from "../epo/familyParser";
import { pctOf } from "../epo/phases";
import type { ISODate } from "../types";

export const GCC_SEARCH = "https://www.gccpo.org/CustomersService/Adv_SearchEn";
export const GCC_SOURCE = "GCC Patent Gazette (search-engine excerpt)";
const FOUND = "2026-12-29";

export interface GccEntry {
  /** GC patent number; null when the excerpt did not show it. */
  patent: string | null;
  application: string;
  filed: ISODate | null;
  /** Publication of the grant; null: the grant itself was not seen. */
  granted: ISODate | null;
  /** PCT application of the same family (matched by priority, title and applicant). */
  pct: string;
  title: string;
  owner: string;
  source: string;
}

const gazette = (n: number) => `https://www.gccpo.org/Doc/PatentGazette/Gazette/Gazette-E/${n}.pdf`;

export const GCC_ENTRIES: GccEntry[] = [
  { patent: "GC0001810", application: "GCC/P/2006/7178", filed: "2006-11-08", granted: "2012-03-31", pct: "US2006-43710", title: "Compound from angiotensin receptor and NEPi used for the treatment of high blood pressure and heart failure", owner: "Novartis AG", source: "https://gcc-sg.org/en/MediaCenter/DigitalLibrary/Documents/5211338969038.pdf" },
  { patent: "GC0011427", application: "GC 2010-15262", filed: "2010-02-13", granted: "2022-08-01", pct: "EP2010-51735", title: "Pharmaceutical composition comprising linagliptin and optionally an SGLT2 inhibitor", owner: "Boehringer Ingelheim", source: gazette(65) },
  { patent: "GC0013181", application: "GC 2019-36973", filed: "2019-02-03", granted: "2024-06-01", pct: "EP2019-52487", title: "Solid compositions comprising a GLP-1 agonist and a salt of N-(8-(2-hydroxybenzoyl)amino)caprylic acid", owner: "Novo Nordisk A/S", source: gazette(87) },
  { patent: "GC0013239", application: "GC 2018-35905", filed: null, granted: "2024-10-01", pct: "EP2018-72835", title: "GLP-1 compositions and uses thereof", owner: "Novo Nordisk A/S", source: gazette(91) },
  { patent: null, application: "24156", filed: null, granted: null, pct: "JP2013-62681", title: "Dihydrate of benzothiophene compound or of a salt thereof, and process for producing the same", owner: "Otsuka Pharmaceutical", source: "https://www.gccpo.org/doc/ElectronicPublication/SpecificationsEn/24156.pdf" },
];

/** Adds the GCC entries of the family's PCT applications. The term runs from the GCC filing date, else the PCT date. */
export function withGcc(fam: PatentFamily): PatentFamily {
  if (fam.members.some((m) => m.publication.country === "GC" && /^GC00/.test(`GC${m.publication.docNumber}`))) return fam;
  const wos = new Map<string, FamilyMember | null>();
  for (const m of fam.members) {
    const own = m.publication.country === "WO" ? pctOf(m.application, true) : null;
    if (own) wos.set(own, m);
    for (const p of m.priorities) {
      const k = pctOf(p);
      if (k && !wos.has(k)) wos.set(k, null);
    }
  }
  const added = GCC_ENTRIES.filter((e) => wos.has(e.pct)).map((e): FamilyMember => {
    const wo = wos.get(e.pct);
    const k = /^([A-Z]{2})(\d{4})-(\d+)$/.exec(e.pct)!;
    // Links the entry to its PCT application. No date: a GCC patent is not a PCT national phase.
    const link: DocRef = { country: "WO", docNumber: `${k[2]}${k[1]}${k[3]}`, kind: "W", date: null };
    const filed = e.filed ?? wo?.application?.date ?? null;
    return {
      familyId: wo?.familyId ?? null,
      publication: { country: "GC", docNumber: e.patent?.replace(/^GC/, "") ?? e.application, kind: e.granted ? "B" : "A", date: e.granted },
      application: { country: "GC", docNumber: e.application.replace(/^GCC?\s*/, "").replace(/^\/P\//, "P/"), kind: "A", date: filed },
      priorities: [...(wo?.priorities ?? []), link],
      legal: [],
      national: {
        source: GCC_SOURCE,
        issue: null,
        asOf: FOUND,
        title: e.title,
        holder: e.owner,
        divisionalOf: null,
        filed,
        status: {
          code: e.granted ? "granted" : "undetermined",
          date: e.granted,
          verified: false,
          basis: `${e.patent ? `${e.patent}, ` : ""}${GCC_SOURCE}: ${e.granted ? "grant published" : "specification published, grant not seen"}; annual fees and current status not verified — check gccpo.org by hand`,
        },
      },
    };
  });
  return added.length ? { ...fam, members: [...fam.members, ...added] } : fam;
}
