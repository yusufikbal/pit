/**
 * PIT Latin: the Latin American members of an EP patent's INPADOC family,
 * grouped per national application, with a status derived from the INPADOC
 * legal events.
 *
 * Verified against live output for EP2922553 (BR: full INPI event stream;
 * MX: grant events and B publications; CO: publication only).
 *
 * - Direct counterpart: the application has the same priorities as the EP
 *   application, or both are national/regional phases of the same PCT
 *   application. Related: linked in the extended family through some other
 *   priority; it may cover different subject-matter.
 * - Status: the latest legal event that states a status (grant, refusal,
 *   appeal against refusal, withdrawal, lapse, cancellation). Events are read
 *   by their English INPADOC description, so they work across offices; a
 *   grant publication (kind B) counts as grant when no event says otherwise.
 * - Nothing is guessed: without a status event or a grant publication the
 *   status is "not available from the EPO data". "In force" is never stated:
 *   renewal fees are not covered.
 */
import { brazilTerm, brOf, readDispatches } from "../brazil/inpi";
import { addMonths, compareIso, formatDate } from "../dates";
import { EASTERN_EUROPE, LATIN_AMERICA, type DocRef, type FamilyMember, type LegalEvent, type NationalRecord, type PatentFamily } from "../epo/familyParser";
import { pctOf } from "../epo/phases";
import type { UaeCheck } from "../gulf/ipdl";
import type { ISODate } from "../types";

/** Regions PIT covers outside the EPO, each a set of patent authorities. */
export const REGIONS = {
  turkey: { name: "Türkiye", countries: { TR: "Türkiye" } as Record<string, string> },
  // Saudi Arabia: national patents (SA) and, before 2021, GCC Patent Office patents (GC) that covered it.
  // Gulf: Saudi Arabia (SA), United Arab Emirates (AE) and GCC Patent Office (GC) members.
  saudi: { name: "Gulf", countries: { SA: "Saudi Arabia", AE: "United Arab Emirates", GC: "GCC Patent Office" } as Record<string, string> },
  latin: { name: "Latin America", countries: LATIN_AMERICA },
  canada: { name: "Canada", countries: { CA: "Canada" } as Record<string, string> },
  us: { name: "United States", countries: { US: "United States" } as Record<string, string> },
  // Eastern Europe: national members of the target countries and Eurasian (EA) patents.
  east: { name: "Eastern Europe", countries: { ...EASTERN_EUROPE, EA: "Eurasian Patent Organization" } as Record<string, string> },
} as const;
export type RegionId = keyof typeof REGIONS;

/** Kind codes of a grant publication: B (most offices); C for Canadian issued patents. */
/** TR: T4 = Turkish translation of a granted European patent (validation), B = national grant. */
/** RU, UA, BY: C1 / C2 = granted patent; MD: B or C. */
const GRANT_KIND: Record<string, RegExp> = { CA: /^C/, US: /^(B\d?|E\d?|A)$/, TR: /^(B\d?|T[34])$/, RU: /^C/, UA: /^C/, BY: /^C/, MD: /^[BC]/ };
const isGrantKind = (country: string, kind: string | null) => !!kind && (GRANT_KIND[country] ?? /^B/).test(kind);

export type LatinStatusCode =
  | "granted"
  | "grant-intended"
  | "examination"
  | "refused"
  | "refusal-appealed"
  | "withdrawn"
  | "lapsed"
  | "grant-cancelled"
  | "undetermined"
  | "published";

export type LatinTone = "positive" | "negative" | "pending" | "neutral";

export interface LatinStatus {
  code: LatinStatusCode;
  label: string;
  tone: LatinTone;
  date: ISODate | null;
  /** What the status was derived from, e.g. "INPADOC event B16A" or "grant publication MX367674B". */
  basis: string;
  /** True when the EPO data contains a status event or grant publication. */
  verified: boolean;
}

export interface LatinFlag {
  kind: "nullity" | "litigation";
  label: string;
  date: ISODate | null;
  /** Parties or INPI's text, where the source states them. */
  detail?: string;
  /** Decided or closed: no longer a threat to the patent. */
  resolved?: boolean;
}

export interface LatinApplication {
  country: string;
  countryName: string;
  applicationNumber: string;
  filingDate: ISODate | null;
  publications: { number: string; kind: string | null; date: ISODate | null }[];
  relation: "direct" | "related";
  status: LatinStatus;
  flags: LatinFlag[];
  /** Latest legal event of any kind. */
  lastEvent: LegalEvent | null;
  events: LegalEvent[];
  /** Term reference date + 20 years (PIT estimate; extensions / adjustments not included). Null for refused/withdrawn. */
  termEnd: ISODate | null;
  /** How `termEnd` was calculated, in a few words. */
  termBasis: string | null;
  office: { name: string; url: string } | null;
  espacenetUrl: string;
  /** US only: approved products that list this patent in the FDA Orange Book. */
  orangeBook?: { brand: string; application: string; expires: string | null }[];
  /** Brazil: INPI's own record, when PIT's gazette index has the application. */
  national?: NationalRecord;
}

export interface LatinResult {
  /** Region searched, e.g. "latin" or "canada". */
  region: RegionId;
  epNumber: string;
  familySize: number;
  direct: LatinApplication[];
  related: LatinApplication[];
  /** Authorities of the region with at least one family member. */
  countries: string[];
  retrievedAt: string;
  dataSource: "epo-ops";
  /** Gulf: what the UAE patent register was asked, and when. */
  uae?: UaeCheck | null;
}

/** National offices' own search services (linked for verification, never scraped). */
export const NATIONAL_OFFICE: Record<string, { name: string; url: string }> = {
  TR: { name: "TÜRKPATENT", url: "https://www.turkpatent.gov.tr/" },
  AR: { name: "INPI Argentina", url: "https://portaltramites.inpi.gob.ar/" },
  CA: { name: "CIPO", url: "https://www.ic.gc.ca/opic-cipo/cpd/eng/search/number.html" },
  US: { name: "USPTO", url: "https://ppubs.uspto.gov/pubwebapp/" },
  AE: { name: "UAE Ministry of Economy", url: "https://eservices.moec.gov.ae/patent/IPDLListingPatent?Domain=36" },
  GC: { name: "GCC Patent Office", url: "https://www.gccpo.org/CustomersService/Adv_SearchEn" },
  BR: { name: "INPI Brasil", url: "https://busca.inpi.gov.br/pePI/" },
  CL: { name: "INAPI", url: "https://www.inapi.cl/" },
  CO: { name: "SIC", url: "https://sipi.sic.gov.co/" },
  MX: { name: "IMPI", url: "https://siga.impi.gob.mx/" },
  PE: { name: "INDECOPI", url: "https://www.indecopi.gob.pe/" },
};

/** Office link for one application: the office's search service (Canada: CIPO patent number search). */
export function officeLink(country: string): { name: string; url: string } | null {
  return NATIONAL_OFFICE[country] ?? null;
}

const STATUS_RULES: { re: RegExp; code: LatinStatusCode }[] = [
  // Order matters: more specific wording first.
  { re: /\bGRANT\b.*\bCANCEL|CANCEL.*\bGRANT\b|GRANT.*ANNUL/, code: "grant-cancelled" },
  { re: /APPEAL AGAINST (THE )?REFUSAL|RECURSO CONTRA|APPEAL.*REJECT/, code: "refusal-appealed" },
  { re: /INTENTION TO GRANT|ALLOWANCE/, code: "grant-intended" },
  // A right restored after a loss: what follows is not determined from the events.
  { re: /\bREINSTATED\b|\bRESTORED\b|\bREVIVED\b|REINSTATEMENT (GRANTED|ALLOWED|ACCEPTED)/, code: "undetermined" },
  { re: /\bREFUS|\bREJECTED\b|\bDENIED\b|DENEGA|\bNEGAD/, code: "refused" },
  { re: /WITHDRAW|ABANDON|ARCHIV|SHELV|DISCONTINU|\bDEAD\b|DISMISS|DESIST/, code: "withdrawn" },
  { re: /\bLAPSE|EXPIR|EXTIN|CADUC|NON[- ]?PAYMENT|NOT PAID|CEASED/, code: "lapsed" },
  { re: /\bGRANTED\b|\bCONCESI[OÓ]N\b|\bGRANT OF (THE )?PATENT\b|\bGRANT(ED)? IN NATIONAL OFFICE\b|\bPATENT GRANTED\b/, code: "granted" },
];

const LABEL: Record<LatinStatusCode, { label: string; tone: LatinTone }> = {
  granted: { label: "Granted", tone: "positive" },
  "grant-intended": { label: "Intention to grant", tone: "pending" },
  examination: { label: "Under examination", tone: "pending" },
  refused: { label: "Refused", tone: "negative" },
  "refusal-appealed": { label: "Refused — appeal pending", tone: "pending" },
  withdrawn: { label: "Withdrawn / abandoned", tone: "negative" },
  lapsed: { label: "Lapsed / expired", tone: "negative" },
  "grant-cancelled": { label: "Grant cancelled", tone: "negative" },
  undetermined: { label: "Status not determined", tone: "neutral" },
  published: { label: "Published — status not available", tone: "neutral" },
};

const FLAG_RULES: { re: RegExp; kind: LatinFlag["kind"]; label: string }[] = [
  { re: /NULLITY|NULIDAD|NULIDADE/, kind: "nullity", label: "Nullity proceedings recorded" },
  { re: /LEGAL ACTION|LITIGATION|SUB JUDICE|COURT/, kind: "litigation", label: "Legal action recorded" },
];

const key = (d: DocRef | null) => (d?.country && d.docNumber ? `${d.country}${d.docNumber}`.replace(/[^A-Z0-9]/gi, "").toUpperCase() : null);

function eventText(e: LegalEvent) {
  return `${e.description ?? ""} ${e.text.join(" ")}`.toUpperCase();
}

/**
 * INPADOC codes whose English description PIT has not seen yet, per office.
 * Confirmed against the office register: CA FZDE on CA3023355 = "Deemed
 * Abandoned and Beyond the Period of Reinstatement" (CIPO).
 */
const CODE_STATUS: Record<string, Record<string, LatinStatusCode>> = {
  CA: { FZDE: "withdrawn", MKLA: "lapsed", MKEX: "lapsed" },
};

/** Status from the events (latest status-bearing event wins), else from a grant publication. */
export function deriveStatus(events: LegalEvent[], publications: LatinApplication["publications"], country = ""): LatinStatus {
  const sorted = [...events].sort((a, b) => compareIso(a.date, b.date));
  for (let i = sorted.length - 1; i >= 0; i--) {
    const e = sorted[i];
    const desc = (e.description ?? "").toUpperCase();
    const code = STATUS_RULES.find((r) => r.re.test(desc))?.code ?? CODE_STATUS[country]?.[e.code.trim().toUpperCase()];
    // A reinstatement re-opens the case: stop here, the outcome after it is not determined.
    if (code === "undetermined") break;
    if (code) {
      return {
        code,
        ...LABEL[code],
        date: e.date,
        basis: `INPADOC event ${e.code}${e.description ? ` "${e.description}"` : ""}`,
        verified: true,
      };
    }
  }
  const grantPub = publications.filter((p) => isGrantKind(country, p.kind)).sort((a, b) => compareIso(a.date, b.date)).at(-1);
  if (grantPub) {
    return { code: "granted", ...LABEL.granted, date: grantPub.date, basis: `grant publication ${grantPub.number}`, verified: true };
  }
  if (sorted.length) {
    const last = sorted.at(-1)!;
    return {
      code: "undetermined",
      ...LABEL.undetermined,
      date: last.date,
      basis: `Latest event ${last.code}${last.description ? ` "${last.description}"` : ""} does not state a status; check the national register`,
      verified: false,
    };
  }
  return {
    code: "published",
    ...LABEL.published,
    date: null,
    basis: "No legal events for this application in the EPO data",
    verified: false,
  };
}

function flagsOf(events: LegalEvent[]): LatinFlag[] {
  const out: LatinFlag[] = [];
  for (const rule of FLAG_RULES) {
    const hits = events.filter((e) => rule.re.test(eventText(e))).sort((a, b) => compareIso(a.date, b.date));
    if (hits.length) out.push({ kind: rule.kind, label: rule.label, date: hits.at(-1)!.date });
  }
  return out;
}

/** A PCT application among the priorities, written one way whatever the office's zero padding. */
const pctPriority = (p: DocRef) => {
  const k = pctOf(p);
  return k ? `WO:${k}` : null;
};

/** Priorities that link a member to others (the application itself counts when it claims no priority). */
function prioritySet(m: FamilyMember): Set<string> {
  const s = new Set(m.priorities.map((p) => pctPriority(p) ?? key(p)).filter((k): k is string => !!k));
  if (s.size === 0) {
    const own = key(m.application);
    if (own) s.add(own);
  }
  // A PCT publication is the PCT application its national phases claim.
  if (m.publication.country === "WO") {
    const own = pctOf(m.application, true);
    if (own) s.add(`WO:${own}`);
  }
  return s;
}

const isPct = (k: string) => k.startsWith("WO");

/**
 * Direct counterpart: the same invention filing as the searched patent — national / regional phase
 * of the same PCT application, or exactly the same priorities. Members of another PCT application
 * are related only, even when filed the same day from the same priority (separate inventions).
 */
export function relationOf(member: FamilyMember, ep: FamilyMember[]): "direct" | "related" {
  if (!ep.length) return "related";
  const mine = prioritySet(member);
  for (const e of ep) {
    const theirs = prioritySet(e);
    const myPct = [...mine].filter(isPct);
    const theirPct = [...theirs].filter(isPct);
    if (myPct.length && theirPct.length) {
      // Both are PCT phases: direct only for the same PCT application.
      if (myPct.some((k) => theirs.has(k))) return "direct";
      continue;
    }
    const same = mine.size > 0 && mine.size === theirs.size && [...mine].every((k) => theirs.has(k));
    if (same) return "direct";
    // National / regional phases of the same PCT application.
    if ([...mine].some((k) => isPct(k) && theirs.has(k))) return "direct";
    // Same filing date as the EP (PCT international filing date) and a shared priority, neither a PCT phase.
    const sameFiling = member.application?.date && member.application.date === e.application?.date;
    if (sameFiling && !myPct.length && !theirPct.length && [...mine].some((k) => theirs.has(k))) return "direct";
  }
  return "related";
}

/**
 * Term reference date. A PCT national phase runs from the international filing date (PCT Art. 11(3)),
 * not from the national entry date the national record may show: when an application claims a
 * PCT application filed earlier than its own date, that PCT date is used, for every country. The
 * United States additionally: continuations run from the earliest non-provisional filing relied
 * upon — US parent applications are not in this data, so the result is labelled an estimate.
 */
export function termReference(members: FamilyMember[], country: string): { date: ISODate | null; basis: string | null } {
  const own = members.map((m) => m.application?.date).find(Boolean) ?? null;
  const pct = members
    .flatMap((m) => m.priorities)
    .filter((p) => (p.country === "WO" || p.kind === "W") && p.date)
    .map((p) => p.date!)
    .sort()[0];
  if (country === "US") {
    // 35 U.S.C. 154(a)(2): 20 years from the earliest US non-provisional or PCT application whose
    // benefit is claimed (continuations, divisionals). Provisional (kind P) and foreign priorities do not count.
    const parent = members
      .flatMap((m) => m.priorities)
      .filter((p) => p.date && ((p.country === "US" && p.kind !== "P") || p.country === "WO"))
      .map((p) => ({ date: p.date!, pct: p.country === "WO" }))
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    const note = " (estimate: PTA, PTE and terminal disclaimers not included)";
    if (parent && (!own || parent.date < own))
      return { date: parent.date, basis: `earliest ${parent.pct ? "PCT" : "US non-provisional parent"} filing date + 20 years${note}` };
    return { date: own, basis: own ? `filing date + 20 years${note}` : null };
  }
  if (pct && (!own || pct < own)) return { date: pct, basis: "international filing date (PCT) + 20 years" };
  return { date: own, basis: own ? "filing date + 20 years" : null };
}

const twentyYears = (r: { date: ISODate | null; basis: string | null }) => ({ end: r.date ? addMonths(r.date, 240) : null, basis: r.basis });

function displayApplication(d: DocRef | null, fallback: string): string {
  return d?.country && d.docNumber ? `${d.country} ${d.docNumber}` : fallback;
}

export function buildLatinResult(
  fam: PatentFamily,
  epNumber: string,
  /** The searched publication (an EP number's 7 digits, or { country, docNumber } for WO / national numbers). */
  anchor: string | { country: string; docNumber: string },
  now = new Date(),
  region: RegionId = "latin",
): LatinResult {
  const countries = REGIONS[region].countries;
  const a = typeof anchor === "string" ? { country: "EP", docNumber: anchor } : anchor;
  const epMembers = fam.members.filter((m) => m.publication.country === a.country && m.publication.docNumber === a.docNumber);

  // Group Latin American members per national application.
  const groups = new Map<string, FamilyMember[]>();
  for (const m of fam.members) {
    const c = m.publication.country;
    if (!c || !(c in countries)) continue;
    // Brazil: "0014722" and "PI0014722" are the same application.
    const k = brOf(m) ?? key(m.application) ?? key(m.publication) ?? `${c}?${groups.size}`;
    groups.set(k, [...(groups.get(k) ?? []), m]);
  }

  const apps: LatinApplication[] = [...groups.values()].map((members) => {
    const first = members[0];
    const country = first.publication.country as string;
    const publications = members
      .map((m) => ({
        number: `${m.publication.country}${m.publication.docNumber}${m.publication.kind ?? ""}`,
        kind: m.publication.kind,
        date: m.publication.date,
      }))
      .sort((a, b) => compareIso(a.date, b.date));
    const seen = new Set<string>();
    const events = members
      .flatMap((m) => m.legal)
      .filter((e) => {
        const k = `${e.code}|${e.date}|${e.description}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .sort((a, b) => compareIso(a.date, b.date));
    const national = members.map((m) => m.national).find(Boolean);
    const br = country === "BR" ? readDispatches(events) : null;
    const own = national?.status;
    let status: LatinStatus = own
      ? { code: own.code, ...LABEL[own.code], date: own.date, basis: own.basis, verified: own.verified ?? own.code !== "undetermined" }
      : (br?.status ?? deriveStatus(br ? [] : events, publications, country));
    const filingDate = national?.filed ?? members.map((m) => m.application?.date).find(Boolean) ?? null;
    const ref = br ? brazilTerm(brOf(first), termReference(members, country).date, events) : null;
    if (br && ref?.end && compareIso(ref.end, now.toISOString().slice(0, 10)) < 0 && !["refused", "withdrawn", "grant-cancelled", "lapsed"].includes(status.code))
      status = { code: "lapsed", label: "Term ended", tone: "negative", date: ref.end, basis: ref.basis ?? "end of term", verified: true };
    const term0 = own ? twentyYears(termReference(members, country)).end : null;
    if (own && term0 && compareIso(term0, now.toISOString().slice(0, 10)) < 0 && !["refused", "withdrawn", "lapsed"].includes(status.code))
      status = { ...status, code: "lapsed", label: "Term ended", tone: "negative", date: term0, basis: `${status.basis}; 20 years from filing have passed` };
    const ended = ["refused", "withdrawn", "grant-cancelled", "lapsed"].includes(status.code);
    const term = ref ?? twentyYears(termReference(members, country));
    const relation = members.some((m) => relationOf(m, epMembers) === "direct") ? "direct" : "related";
    return {
      country,
      countryName: countries[country],
      applicationNumber: displayApplication(first.application, publications[0]?.number ?? country),
      filingDate,
      publications,
      relation,
      status,
      flags: br ? br.flags : flagsOf(events),
      lastEvent: events.at(-1) ?? null,
      events,
      termEnd: ended ? null : term.end,
      termBasis: ended ? null : term.basis,
      office: officeLink(country),
      espacenetUrl: `https://worldwide.espacenet.com/patent/search?q=pn%3D${encodeURIComponent(publications.at(-1)?.number ?? "")}`,
      ...(national ? { national } : {}),
    };
  });

  const order = (a: LatinApplication, b: LatinApplication) =>
    a.countryName.localeCompare(b.countryName) || compareIso(a.filingDate, b.filingDate);
  return {
    region,
    epNumber,
    familySize: fam.members.length,
    direct: apps.filter((a) => a.relation === "direct").sort(order),
    related: apps.filter((a) => a.relation === "related").sort(order),
    countries: [...new Set(apps.map((a) => a.country))].sort(),
    retrievedAt: now.toISOString(),
    dataSource: "epo-ops",
  };
}

/** What a national office's own record adds to the status: divisional of, nullity and court proceedings. */
export function nationalNotes(a: LatinApplication): string[] {
  if (!a.national) return [];
  return [
    ...(a.national.divisionalOf ? [`Divisional of ${a.national.divisionalOf}`] : []),
    ...a.flags.map((f) => `${f.label}${f.date ? ` ${formatDate(f.date)}` : ""}`),
  ];
}
