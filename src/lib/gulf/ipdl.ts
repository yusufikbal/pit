/**
 * UAE patent register: the public patent search ("IPDL") of the UAE Ministry of Economy and Tourism,
 * eservices.moec.gov.ae/patent/IPDLListingPatent. The page needs no login; PIT asks it for one PCT
 * application number at a time, the way the page itself does.
 *
 * The register covers national UAE filings only. Patents of the GCC Patent Office (filed until
 * 6 January 2021, valid in the UAE as well) are a different register, which has no automated access.
 */
import { addMonths, compareIso } from "../dates";
import type { DocRef, FamilyMember, LegalEvent, NationalRecord, PatentFamily } from "../epo/familyParser";
import { pctKey } from "../epo/pctKey";
import { pctOf } from "../epo/phases";
import type { ISODate } from "../types";

export const IPDL_PAGE = "https://eservices.moec.gov.ae/patent/IPDLListingPatent?Domain=36";
export const IPDL_SOURCE = "UAE Ministry of Economy patent register";

/** One row of the register, as PIT keeps it. */
export interface UaeRecord {
  application: string;
  registration: string | null;
  /** The register's own status text. */
  status: string;
  pct: string;
  /** International filing date (the term runs from it). */
  filed: ISODate | null;
  /** Entry into the UAE. */
  entered: ISODate | null;
  registered: ISODate | null;
  title: string;
  owner: string;
}

/** The answer for one PCT application. `records` is empty when the register has none. */
export interface UaeLookup {
  pct: string;
  asOf: ISODate;
  records: UaeRecord[];
}

/** What was checked for a family: shown next to the result. */
export interface UaeCheck {
  checked: { pct: string; asOf: ISODate; found: number }[];
  /** PCT applications the register could not be asked for (no answer, or left out). */
  failed: string[];
}

/** dd-mm-yyyy → ISO; "01-01-1900" is the register's empty date. */
export function ipdlDate(s: unknown): ISODate | null {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(s ?? "").trim());
  return m && m[3] !== "1900" ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** "PCT/EP2019/079214", "pct/ep2024/086167", "PCT/EP03/050776" → "EP2019-79214". */
export function registerPct(s: string): string | null {
  const m = /PCT\s*\/?\s*([A-Z]{2})\s*(\d{4}|\d{2})\s*\/\s*(\d+)/i.exec(s);
  if (!m) return null;
  const year = m[2].length === 4 ? m[2] : `${Number(m[2]) > 50 ? "19" : "20"}${m[2]}`;
  return pctKey(`${m[1]}${year}${m[3]}`);
}

/**
 * The search is "contains", and old records write the number differently (PCT/EP03/050776). The bare
 * serial finds every spelling; short serials would match too much and are searched with the year.
 */
export function searchTerm(pct: string): string | null {
  const m = /^[A-Z]{2}(\d{4})-(\d+)$/.exec(pct);
  if (!m) return null;
  return Number(m[2]) >= 10000 ? m[2] : `${m[1]}/${m[2].padStart(6, "0")}`;
}

/** Rows of the register's answer that belong to this PCT application; null when the answer has another shape. */
export function parseIpdl(body: unknown, pct: string): UaeRecord[] | null {
  const list = (body as { data?: { PatnentDossierCardDetails?: { List?: unknown } } })?.data?.PatnentDossierCardDetails?.List;
  if (!Array.isArray(list)) return null;
  const text = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
  return (list as Record<string, unknown>[])
    .filter((r) => registerPct(text(r.PCTInternationalApplicationNumber)) === pct)
    .map((r) => ({
      application: text(r.ApplicationNumber),
      registration: text(r.RegistrationNumber) || null,
      status: text(r.LegalStatus),
      pct,
      filed: ipdlDate(r.ApplicationDate) ?? ipdlDate(r.PCTInternationalApplicationDate),
      entered: ipdlDate(r.FilingDate),
      registered: ipdlDate(r.RegistrationDate),
      title: text(r.Title),
      owner: text(r.OwnerName),
    }))
    .filter((r) => r.application);
}

/** The register's status text → PIT's status. Unknown wording stays undetermined. */
export function uaeStatus(r: UaeRecord): NonNullable<NationalRecord["status"]> {
  const s = r.status.toLowerCase();
  const basis = `${IPDL_SOURCE}: "${r.status}"${r.registration ? `, patent no. ${r.registration}` : ""}`;
  if (/^registration (lapse|expired|cancel|revok|nullif)/.test(s)) return { code: "lapsed", date: null, basis };
  if (/^(withdrawn|abandon)/.test(s)) return { code: "withdrawn", date: null, basis };
  if (/expired without registration/.test(s)) return { code: "withdrawn", date: null, basis };
  if (/^(refus|reject)/.test(s)) return { code: "refused", date: null, basis };
  if (/^registered/.test(s)) return { code: "granted", date: r.registered, basis };
  if (/waiting|examination|payment|classification|publication/.test(s)) return { code: "examination", date: null, basis };
  return { code: "undetermined", date: null, basis };
}

/** PCT applications of a family, those of the searched publication first. */
export function pctsOf(fam: PatentFamily, isDirect: (m: FamilyMember) => boolean): string[] {
  const of = (m: FamilyMember) => [m.publication.country === "WO" ? pctOf(m.application, true) : null, ...m.priorities.map((p) => pctOf(p))].filter((k): k is string => !!k);
  return [...new Set([...fam.members.filter(isDirect).flatMap(of), ...fam.members.flatMap(of)])];
}

/** Adds the register's records to the family as UAE members (never twice). */
export function withUaeRecords(fam: PatentFamily, lookups: UaeLookup[]): PatentFamily {
  const added: FamilyMember[] = [];
  const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
  const held = new Set(fam.members.filter((m) => m.publication.country === "AE").flatMap((m) => [digits(m.publication.docNumber), digits(m.application?.docNumber)]));
  for (const l of lookups) {
    const wo = fam.members.find((m) => m.publication.country === "WO" && pctOf(m.application, true) === l.pct);
    const k = /^([A-Z]{2})(\d{4})-(\d+)$/.exec(l.pct);
    for (const r of l.records) {
      if (held.has(digits(r.application)) || !k) continue;
      held.add(digits(r.application));
      const filed = r.filed ?? wo?.application?.date ?? null;
      const pct: DocRef = { country: "WO", docNumber: `${k[2]}${k[1]}${k[3]}`, kind: "W", date: filed };
      const base = {
        familyId: wo?.familyId ?? null,
        application: { country: "AE", docNumber: r.application, kind: "A", date: filed },
        priorities: [...(wo?.priorities ?? []), pct],
        legal: [] as LegalEvent[],
        national: { source: IPDL_SOURCE, issue: null, asOf: l.asOf, title: r.title, holder: r.owner, divisionalOf: null, filed, status: uaeStatus(r) },
      };
      added.push({ ...base, publication: { country: "AE", docNumber: r.registration ?? r.application, kind: r.registration ? "B" : "A", date: r.registered ?? r.entered } });
    }
  }
  return added.length ? { ...fam, members: [...fam.members, ...added] } : fam;
}

/** 20 years from the international filing date; the UAE has no extension. */
export const uaeTermEnd = (filed: ISODate | null): ISODate | null => (filed ? addMonths(filed, 240) : null);

/** "UAE register checked 29.12.2026: no record for PCT/EP2006/061956" — null when nothing was checked. */
export function uaeCheckText(c: UaeCheck | null | undefined, show: (d: ISODate) => string): string | null {
  if (!c || (!c.checked.length && !c.failed.length)) return null;
  const name = (k: string) => k.replace(/^([A-Z]{2})(\d{4})-(\d+)$/, (_, o: string, y: string, n: string) => `PCT/${o}${y}/${n.padStart(6, "0")}`);
  const none = c.checked.filter((x) => !x.found);
  const oldest = c.checked.map((x) => x.asOf).sort(compareIso)[0];
  return [
    none.length ? `no record for ${none.map((x) => name(x.pct)).join(", ")}` : "",
    c.checked.length - none.length ? `records found for ${c.checked.filter((x) => x.found).map((x) => name(x.pct)).join(", ")}` : "",
    c.failed.length ? `not checked: ${c.failed.map(name).join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("; ")
    .replace(/^/, `${IPDL_SOURCE}${oldest ? ` (${show(oldest)})` : ""}: `);
}
