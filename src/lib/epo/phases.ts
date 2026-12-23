/**
 * National and regional phases of a PCT application that are not (yet) documents of the INPADOC
 * family. Two EPO sources name them:
 *  - INPADOC events on the WO publication, reported by WIPO: WWE / ENP (entry), WWP (published),
 *    WWG (granted), WWR (refused), WWW (withdrawn), each with "Ref Document Number" and
 *    "Country of Ref Document";
 *  - the European Patent Register, whose record of a Euro-PCT application names the WO publication
 *    and the PCT application.
 */
import type { ISODate } from "../types";
import { parseEpoDate } from "../dates";
import type { DocRef, FamilyMember, LegalEvent, PatentFamily } from "./familyParser";
import { pctKey } from "./pctKey";

/** Key of a reference to a PCT application: "WO 2014IB64233" as well as "IB 2014064233 W". */
export function pctOf(d: DocRef | null, isPct = d?.country === "WO" || d?.kind === "W"): string | null {
  if (!isPct || !d?.docNumber) return null;
  return pctKey(d.docNumber) ?? (d.country && d.country !== "WO" ? pctKey(`${d.country}${d.docNumber}`) : null);
}

export interface PhaseEntry {
  country: string;
  /** Number as reported (application or publication number of the office). */
  number: string;
  events: LegalEvent[];
}

const CODES = ["WWE", "ENP", "WWP", "WWG", "WWR", "WWW"];

function field(e: LegalEvent, name: string): string | null {
  const re = new RegExp(`\\b${name}:?\\s+(\\S.*?)(?=\\s+(?:Ref Country Code|Ref Document Number|Country of Ref Document|Kind Code of Ref Document|Effective DATE|Free Format Text)\\b|$)`, "i");
  for (const line of e.text) {
    const m = re.exec(line);
    if (m) return m[1].trim();
  }
  return null;
}

/** One entry per office named in the events of the WO publication. */
export function phaseEntries(wo: FamilyMember[]): PhaseEntry[] {
  const byCountry = new Map<string, { rank: number; entry: PhaseEntry }>();
  for (const e of wo.flatMap((m) => m.legal)) {
    const rank = CODES.indexOf(e.code.trim().toUpperCase());
    if (rank < 0) continue;
    const country = (field(e, "Country of Ref Document") ?? field(e, "Ref Country Code"))?.toUpperCase();
    const number = field(e, "Ref Document Number")?.replace(/\s+/g, "").toUpperCase();
    if (!country || !/^[A-Z]{2}$/.test(country) || !number) continue;
    const known = byCountry.get(country);
    if (!known) byCountry.set(country, { rank, entry: { country, number, events: [e] } });
    else {
      known.entry.events.push(e);
      if (rank < known.rank) Object.assign(known, { rank, entry: { ...known.entry, number } });
    }
  }
  return [...byCountry.values()].map((x) => x.entry);
}

/** "2024822345", "24822345" or "24822345.3" → the EPO's epodoc application number EP20240822345. */
export function epApplicationEpodoc(number: string): string | null {
  const n = number.toUpperCase().replace(/^EP/, "").split(".")[0].replace(/\D/g, "");
  const m = /^(\d{4})0?(\d{6})$/.exec(n) ?? /^(\d{2})(\d{6})$/.exec(n);
  if (!m) return null;
  const year = m[1].length === 4 ? m[1] : `${Number(m[1]) >= 78 ? "19" : "20"}${m[1]}`;
  return `EP${year}0${m[2]}`;
}

export interface EpPhase {
  /** EP publication number (7 digits); null while the EP has not published the entry. */
  docNumber: string | null;
  kind: string | null;
  date: ISODate | null;
  /** EP application number, e.g. 24822345. */
  application: string | null;
  /** Register status text of the record. */
  status: string | null;
}

/** The Register record that names this WO publication or PCT application. Any other record is ignored. */
export function epPhaseIn(xml: string, wo: string, pct: string | null): EpPhase | null {
  const tag = (s: string, name: string) => new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${name}>`).exec(s)?.[1]?.trim() ?? null;
  const refs = (block: string, name: string) =>
    [...block.matchAll(new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${name}>`, "g"))].map((m) => ({
      country: tag(m[1], "country"),
      docNumber: tag(m[1], "doc-number"),
      kind: tag(m[1], "kind"),
      date: parseEpoDate(tag(m[1], "date")),
    }));
  for (const [block] of xml.matchAll(/<(?:\w+:)?register-document(?=[\s>])[\s\S]*?<\/(?:\w+:)?register-document>/g)) {
    const pubs = refs(block, "publication-reference");
    const apps = refs(block, "application-reference");
    const same = pubs.some((p) => p.country === "WO" && p.docNumber?.replace(/\D/g, "") === wo) || (!!pct && apps.some((a) => pctOf(a) === pct));
    if (!same) continue;
    const eps = pubs.filter((p) => p.country === "EP" && p.docNumber);
    const ep = eps.find((p) => /^B/.test(p.kind ?? "")) ?? eps[0] ?? null;
    return {
      docNumber: ep?.docNumber ?? null,
      kind: ep?.kind ?? null,
      date: ep?.date ?? null,
      application: apps.find((a) => a.country === "EP")?.docNumber ?? null,
      status: /\sstatus="([^"]*)"/.exec(block)?.[1] ?? null,
    };
  }
  return null;
}

/** A family member for a phase the family does not hold: same priorities and international filing date as the WO. */
function memberOf(wo: FamilyMember, publication: DocRef, application: string, legal: LegalEvent[]): FamilyMember {
  const pct = pctOf(wo.application, true);
  const p = pct ? /^([A-Z]{2})(\d{4})-(\d+)$/.exec(pct) : null;
  const filed = wo.application?.date ?? null;
  return {
    familyId: wo.familyId,
    publication,
    application: { country: publication.country, docNumber: application, kind: "A", date: filed },
    priorities: p ? [...wo.priorities, { country: "WO", docNumber: `${p[2]}${p[1]}${p[3]}`, kind: "W", date: filed }] : wo.priorities,
    legal,
  };
}

export function withEpPhase(fam: PatentFamily, wo: FamilyMember, ep: EpPhase): PatentFamily {
  const number = ep.docNumber ?? ep.application;
  if (!number) return fam;
  return { ...fam, members: [...fam.members, memberOf(wo, { country: "EP", docNumber: number, kind: ep.docNumber ? ep.kind : null, date: ep.date }, ep.application ?? number, [])] };
}

/** Adds the phases WIPO reported for these offices when the family has no document of them. */
export function withReportedPhases(fam: PatentFamily, wo: FamilyMember[], offices: string[], isDirect: (m: FamilyMember) => boolean): PatentFamily {
  if (!wo.length) return fam;
  const added = phaseEntries(wo)
    .filter((e) => offices.includes(e.country))
    .map((e) => ({ ...e, number: e.number.replace(new RegExp(`^${e.country}`), "") }))
    .filter((e) => {
      const digits = e.number.replace(/\D/g, "");
      return !fam.members.some(
        (m) =>
          m.publication.country === e.country &&
          !/^T/.test(m.publication.kind ?? "") &&
          (isDirect(m) || [m.publication.docNumber, m.application?.docNumber].some((n) => !!digits && !!n && n.replace(/\D/g, "").endsWith(digits))),
      );
    })
    .map((e) => memberOf(wo[0], { country: e.country, docNumber: e.number, kind: null, date: null }, e.number, e.events));
  return added.length ? { ...fam, members: [...fam.members, ...added] } : fam;
}
