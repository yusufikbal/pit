/**
 * Jurisdiction registry (version 2026-12-15): the filing routes and rules PIT applies per country.
 *
 * Every value below was read from an official source on 15.12.2026 (listed in SOURCES) unless the
 * field is marked in `unverified`. Rules PIT does not model are said so (never filled with a guess).
 * Add a country by adding an entry: the engines read only this file.
 */
import { addMonths } from "../dates";
import type { ISODate } from "../types";

export const REGISTRY_VERSION = "2026-12-15";

export const SOURCES = {
  pctTimeLimits: { name: "WIPO · Time limits for entering the national / regional phase under PCT Chapters I and II", url: "https://www.wipo.int/pct/en/texts/time_limits.html" },
  pctStates: { name: "WIPO · PCT Contracting States (dates of becoming bound)", url: "https://www.wipo.int/pct/en/pct_contracting_states.html" },
  pctReservations: { name: "WIPO · PCT reservations, declarations, notifications and incompatibilities", url: "https://www.wipo.int/pct/en/texts/reservations/res_incomp.html" },
  paris: { name: "WIPO Lex · Paris Convention, contracting parties (in force)", url: "https://www.wipo.int/wipolex/en/treaties/ShowResults?search_what=C&treaty_id=2" },
  trips: { name: "TRIPS Agreement, Art. 33 (term of protection: at least 20 years from filing)", url: "https://www.wto.org/english/docs_e/legal_e/27-trips_04c_e.htm" },
} as const;

/**
 * Reinstatement after missing the national phase time limit:
 *  "rule-49.6"   PCT Rule 49.6 applies (no incompatibility notified): request within 2 months from the
 *                removal of the cause, at most 12 months after the time limit; criteria (unintentional /
 *                due care) depend on the office.
 *  "national"    The office applies its own national remedy (described in `note`).
 *  "not-applied" The office notified incompatibility with Rule 49.6 (Rule 49.6(f)); check national law.
 */
export type Reinstatement = "rule-49.6" | "national" | "not-applied";

export interface Jurisdiction {
  code: string;
  name: string;
  /** Date the country became bound by the PCT; null = not a PCT contracting state. */
  pctSince: ISODate | null;
  /** Ordinary national phase time limit (PCT Chapter I), months from the priority date. */
  nationalPhaseMonths: number | null;
  /** A later time limit available against a late-entry fee, months from the priority date. */
  lateEntryMonths?: number;
  reinstatement: Reinstatement | null;
  reinstatementNote?: string;
  /** Restoration of the right of priority by the office (PCT Rule 49ter.2): false where incompatibility was notified. */
  priorityRestoration: boolean | null;
  /** Date the Paris Convention entered into force for the country. */
  parisSince: ISODate | null;
  /** European patents: an EPC contracting state (EP grants can be validated / take effect). */
  epc?: { since: ISODate | null; validationMonths: number | null };
  /** Patent term rule PIT applies. */
  term: string;
  /** Term extensions / certificates that exist in the country (PIT models only those marked). */
  extensions: { name: string; modelled: boolean }[];
  /** Fields not checked against an official source in this registry version. */
  unverified: string[];
}

const TERM_20 = "20 years from the filing date (international filing date for a PCT national phase)";
const NOT_MODELLED = (name: string) => ({ name, modelled: false });

const pct = (since: string, months: number, extra: Partial<Jurisdiction> = {}): Partial<Jurisdiction> => ({
  pctSince: since,
  nationalPhaseMonths: months,
  reinstatement: "rule-49.6",
  priorityRestoration: true,
  ...extra,
});
const nonPct: Partial<Jurisdiction> = { pctSince: null, nationalPhaseMonths: null, reinstatement: null, priorityRestoration: null };

const J = (code: string, name: string, parisSince: string, rules: Partial<Jurisdiction>, extra: Partial<Jurisdiction> = {}): Jurisdiction => ({
  code,
  name,
  parisSince,
  term: TERM_20,
  extensions: [],
  unverified: [],
  pctSince: null,
  nationalPhaseMonths: null,
  reinstatement: null,
  priorityRestoration: null,
  ...rules,
  ...extra,
});

export const JURISDICTIONS: Record<string, Jurisdiction> = Object.fromEntries(
  [
    J("TR", "Türkiye", "1925-10-10", pct("1996-01-01", 30, { lateEntryMonths: 33 }), {
      epc: { since: "2000-11-01", validationMonths: 3 },
      unverified: ["epc.validationMonths (TÜRKPATENT rule, not retrieved)"],
      extensions: [],
    }),
    J("US", "United States", "1887-05-30", pct("1978-01-24", 30), {
      term: "20 years from the earliest non-provisional US / PCT filing relied upon; PTA and PTE can extend it",
      extensions: [NOT_MODELLED("Patent term adjustment (PTA)"), NOT_MODELLED("Patent term extension (PTE, 35 U.S.C. 156)")],
    }),
    J(
      "CA",
      "Canada",
      "1923-09-01",
      pct("1990-01-02", 30, {
        lateEntryMonths: 42,
        reinstatement: "national",
        reinstatementNote: "Up to 12 months after the 30-month time limit, against a fee and the requirements of subsection 154(3) of the Patent Rules (late entry).",
        priorityRestoration: false,
      }),
      { extensions: [{ name: "Certificate of supplementary protection (CSP)", modelled: true }] },
    ),
    // Saudi Arabia (added 16.12.2026): PCT bound 3 August 2013, 30 months (WIPO tables); no PCT
    // incompatibility notified; Paris Convention in force 11 March 2004 (WIPO Lex).
    J("SA", "Saudi Arabia", "2004-03-11", pct("2013-08-03", 30), {
      extensions: [NOT_MODELLED("Patent term extension for regulatory approval delay (Saudi Patent Law implementing regulations)")],
      unverified: ["extensions"],
    }),
    // United Arab Emirates (added 16.12.2026): PCT bound 10 March 1999, 30 months (WIPO tables); no PCT
    // incompatibility notified; Paris Convention in force 19 September 1996 (WIPO Lex).
    J("AE", "United Arab Emirates", "1996-09-19", pct("1999-03-10", 30), { unverified: ["extensions"] }),
    // Central America and Eastern Europe (added 22.12.2026): PCT bound dates and Paris Convention
    // entry into force from WIPO (PCT Contracting States; WIPO Lex, Paris Convention), national phase
    // months from WIPO's time-limit table, EPC dates from the EPO's member-state list (all read
    // 22.12.2026). Slovenia, Latvia and Lithuania are not in WIPO's national-phase table: their
    // national PCT route is closed (only via a European patent).
    J("BZ", "Belize", "2000-06-17", pct("2000-06-17", 30)),
    J("PL", "Poland", "1919-11-10", pct("1990-12-25", 30), { epc: { since: "2004-03-01", validationMonths: null }, unverified: ["epc.validationMonths"] }),
    J("CZ", "Czechia", "1993-01-01", pct("1993-01-01", 31), { epc: { since: "2002-07-01", validationMonths: null }, unverified: ["epc.validationMonths"] }),
    J("SK", "Slovakia", "1993-01-01", pct("1993-01-01", 31), { epc: { since: "2002-07-01", validationMonths: null }, unverified: ["epc.validationMonths"] }),
    J("HU", "Hungary", "1909-01-01", pct("1980-06-27", 31), { epc: { since: "2003-01-01", validationMonths: null }, unverified: ["epc.validationMonths"] }),
    J("RO", "Romania", "1920-10-06", pct("1979-07-23", 30), { epc: { since: "2003-03-01", validationMonths: null }, unverified: ["epc.validationMonths"] }),
    J("BG", "Bulgaria", "1921-06-13", pct("1984-05-21", 31), { epc: { since: "2002-07-01", validationMonths: null }, unverified: ["epc.validationMonths"] }),
    J("HR", "Croatia", "1991-10-08", pct("1998-07-01", 31), { epc: { since: "2008-01-01", validationMonths: null }, unverified: ["epc.validationMonths"] }),
    J("SI", "Slovenia", "1991-06-25", { ...pct("1994-03-01", 31), nationalPhaseMonths: null }, { epc: { since: "2002-12-01", validationMonths: null }, unverified: ["epc.validationMonths"] }),
    J("EE", "Estonia", "1994-08-24", pct("1994-08-24", 31), { epc: { since: "2002-07-01", validationMonths: null }, unverified: ["epc.validationMonths"] }),
    J("LV", "Latvia", "1993-09-07", { ...pct("1993-09-07", 31), nationalPhaseMonths: null }, { epc: { since: "2005-07-01", validationMonths: null }, unverified: ["epc.validationMonths"] }),
    J("LT", "Lithuania", "1994-05-22", { ...pct("1994-07-05", 31), nationalPhaseMonths: null }, { epc: { since: "2004-12-01", validationMonths: null }, unverified: ["epc.validationMonths"] }),
    J("UA", "Ukraine", "1991-12-25", pct("1991-12-25", 31), { extensions: [NOT_MODELLED("Patent term extension for medicines")], unverified: ["extensions"] }),
    J("MD", "Moldova", "1991-12-25", pct("1991-12-25", 31), { epc: { since: "2026-06-01", validationMonths: null }, unverified: ["epc.validationMonths"] }),
    J("BY", "Belarus", "1991-12-25", pct("1991-12-25", 31), { extensions: [NOT_MODELLED("Patent term extension for medicines")], unverified: ["extensions"] }),
    J("RU", "Russia", "1965-07-01", pct("1978-03-29", 31), { extensions: [NOT_MODELLED("Patent term extension for medicines (Civil Code art. 1363)")], unverified: ["extensions"] }),
    J("AR", "Argentina", "1967-02-10", nonPct),
    J("BO", "Bolivia", "1993-11-04", nonPct),
    J("BR", "Brazil", "1884-07-07", pct("1978-04-09", 30, { priorityRestoration: false })),
    J("CL", "Chile", "1991-06-14", pct("2009-06-02", 30)),
    J("CO", "Colombia", "1996-09-03", pct("2001-02-28", 31, { priorityRestoration: false })),
    J("CR", "Costa Rica", "1995-10-31", pct("1999-08-03", 31)),
    J("CU", "Cuba", "1904-11-17", pct("1996-07-16", 30, { priorityRestoration: false })),
    J("DO", "Dominican Republic", "1890-07-11", pct("2007-05-28", 30)),
    J("EC", "Ecuador", "1999-06-22", pct("2001-05-07", 31)),
    J("GT", "Guatemala", "1998-08-18", pct("2006-10-14", 30)),
    J("HN", "Honduras", "1994-02-04", pct("2006-06-20", 30)),
    J(
      "MX",
      "Mexico",
      "1903-09-07",
      pct("1995-01-01", 30, {
        reinstatement: "not-applied",
        reinstatementNote: "IMPI notified incompatibility with PCT Rule 49.6 (Rule 49.6(f)): reinstatement of the national phase depends on Mexican law.",
      }),
      { extensions: [NOT_MODELLED("Supplementary certificate for grant delays (Federal Law on Industrial Property, 2020)")], unverified: ["extensions"] },
    ),
    J("NI", "Nicaragua", "1996-07-03", pct("2003-03-06", 30)),
    J("PA", "Panama", "1996-10-19", pct("2012-09-07", 30)),
    J("PE", "Peru", "1995-04-11", pct("2009-06-06", 30)),
    J("PY", "Paraguay", "1994-05-28", nonPct),
    J("SV", "El Salvador", "1994-02-19", pct("2006-08-17", 30)),
    J("UY", "Uruguay", "1967-03-18", pct("2025-01-07", 30)),
    J("VE", "Venezuela", "1995-09-12", nonPct),
  ].map((j) => [j.code, j]),
);

/** The European Patent Office as a regional office (EP applications, Euro-PCT). */
export const EPO_REGION = { code: "EP", name: "European Patent Office", nationalPhaseMonths: 31 } as const;

export function jurisdiction(code: string): Jurisdiction | null {
  return JURISDICTIONS[code] ?? null;
}

/** Was the country bound by the PCT on the international filing date? (A later accession opens no route for that application.) */
export function pctAvailable(code: string, internationalFilingDate: ISODate): boolean {
  const j = jurisdiction(code);
  return !!j?.pctSince && j.pctSince <= internationalFilingDate;
}

export interface NationalPhaseDeadline {
  /** Ordinary time limit. */
  date: ISODate;
  months: number;
  /** Later time limit against a late-entry fee, if any. */
  lateEntry: ISODate | null;
  /** Latest date reinstatement could still be requested (exceptional; conditions apply), if available. */
  reinstatementUntil: ISODate | null;
  basis: string;
}

/** The national phase time limit for an application with this priority date (null when the PCT route is not available). */
export function nationalPhaseDeadline(code: string, priorityDate: ISODate, internationalFilingDate: ISODate): NationalPhaseDeadline | null {
  const j = jurisdiction(code);
  if (!j?.nationalPhaseMonths || !pctAvailable(code, internationalFilingDate)) return null;
  const date = addMonths(priorityDate, j.nationalPhaseMonths);
  const lateEntry = j.lateEntryMonths ? addMonths(priorityDate, j.lateEntryMonths) : null;
  // Rule 49.6(b): at most 12 months from the expiry of the Article 22 time limit. A national remedy
  // (Canada's late entry) is the late-entry date itself.
  const reinstatementUntil = j.reinstatement === "rule-49.6" ? addMonths(date, 12) : null;
  return {
    date,
    months: j.nationalPhaseMonths,
    lateEntry,
    reinstatementUntil,
    basis: `${j.nationalPhaseMonths} months from the priority date (${SOURCES.pctTimeLimits.name})`,
  };
}

/** Paris Convention priority year: a direct national filing claiming the priority is possible until this date. */
export function parisPriorityDeadline(code: string, firstFilingDate: ISODate): ISODate | null {
  const j = jurisdiction(code);
  if (!j?.parisSince || j.parisSince > firstFilingDate) return null;
  return addMonths(firstFilingDate, 12);
}
