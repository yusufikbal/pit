/**
 * Future national filing risk: for one invention (an EP patent's family) and one country, can it
 * still give rise to rights there, and by which route? Pure function over the family data and the
 * jurisdiction registry. A closed ordinary window never means "no national application exists".
 */
import { addMonths, formatDate } from "../dates";
import type { LatinApplication } from "../latin/buildLatin";
import type { DrugRegionPatents } from "../library/regions";
import type { TrValidity } from "../library/model";
import type { ISODate } from "../types";
import { jurisdiction, nationalPhaseDeadline, parisPriorityDeadline, pctAvailable, REGISTRY_VERSION } from "./registry";

export type ResearchState =
  | "NATIONAL_FILING_CONFIRMED"
  | "PARIS_PRIORITY_WINDOW_OPEN"
  | "PCT_NATIONAL_PHASE_OPEN"
  | "EP_VALIDATION_POSSIBLE"
  | "RESTORATION_POSSIBLE"
  | "DIVISIONAL_POSSIBLE"
  | "REPORTING_DELAY_POSSIBLE"
  | "NO_NATIONAL_RECORD_FOUND"
  | "ENTRY_WINDOW_CLOSED"
  | "INSUFFICIENT_DATA_COVERAGE"
  | "SOURCE_UNAVAILABLE"
  | "NOT_APPLICABLE";

export const STATE_LABEL: Record<ResearchState, string> = {
  NATIONAL_FILING_CONFIRMED: "National filing on record",
  PARIS_PRIORITY_WINDOW_OPEN: "Paris priority year open",
  PCT_NATIONAL_PHASE_OPEN: "PCT national phase open",
  EP_VALIDATION_POSSIBLE: "EP validation possible",
  RESTORATION_POSSIBLE: "Reinstatement possible (exceptional)",
  DIVISIONAL_POSSIBLE: "Divisional possible",
  REPORTING_DELAY_POSSIBLE: "Entry may not be reported yet",
  NO_NATIONAL_RECORD_FOUND: "No national record found",
  ENTRY_WINDOW_CLOSED: "Ordinary entry window closed",
  INSUFFICIENT_DATA_COVERAGE: "Insufficient data",
  SOURCE_UNAVAILABLE: "Source unavailable",
  NOT_APPLICABLE: "Route not applicable",
};

/** States that call for attention (a right may still arise). */
export const OPEN_STATES = new Set<ResearchState>([
  "PARIS_PRIORITY_WINDOW_OPEN",
  "PCT_NATIONAL_PHASE_OPEN",
  "EP_VALIDATION_POSSIBLE",
  "RESTORATION_POSSIBLE",
  "DIVISIONAL_POSSIBLE",
  "REPORTING_DELAY_POSSIBLE",
]);

export interface FutureRisk {
  ep: string;
  wo: string | null;
  country: string;
  states: ResearchState[];
  /** The next date that matters (deadline of the open route), if any. */
  nextDeadline: ISODate | null;
  /** End of a right that could still arise: exact when the term reference is known, else a latest bound. */
  potentialEnd: { date: ISODate; exact: boolean } | null;
  route: string;
  /** Conditions and evidence, in short sentences. */
  notes: string[];
  basis: string;
}

/** Ordinary PCT reporting: national entries can take months to appear in the EPO family data. */
const REPORTING_DELAY_MONTHS = 18;
const PENDING = new Set(["published", "examination", "grant-intended", "refusal-appealed", "undetermined"]);

function membersIn(f: DrugRegionPatents, country: string): LatinApplication[] {
  return [...f.us, ...f.canada, ...f.latin].filter((a) => a.country === country);
}

export interface RiskInputs {
  family: DrugRegionPatents;
  country: string;
  today: ISODate;
  /** Türkiye: the library's TR status of this EP patent. */
  trValidity?: TrValidity;
}

export function futureRisk({ family: f, country, today, trValidity }: RiskInputs): FutureRisk {
  const out: FutureRisk = { ep: f.ep, wo: f.pct?.wo ?? null, country, states: [], nextDeadline: null, potentialEnd: null, route: "—", notes: [], basis: `Jurisdiction registry ${REGISTRY_VERSION}` };
  const add = (s: ResearchState) => !out.states.includes(s) && out.states.push(s);
  const deadline = (d: ISODate) => {
    if (d >= today && (!out.nextDeadline || d < out.nextDeadline)) out.nextDeadline = d;
  };
  if (f.error) {
    add("SOURCE_UNAVAILABLE");
    out.notes.push(`Family data not retrieved: ${f.error}`);
    return out;
  }
  const j = jurisdiction(country);
  if (!j && country !== "TR") {
    add("INSUFFICIENT_DATA_COVERAGE");
    out.notes.push("Country not in the jurisdiction registry.");
    return out;
  }

  // Türkiye through the European patent (EP validation), judged on its own.
  if (country === "TR") {
    if (trValidity === "validated") {
      add("NATIONAL_FILING_CONFIRMED");
      out.route = "EP validation";
      out.notes.push("Validated in Türkiye (library).");
      return out;
    }
    const epcSince = j?.epc?.since;
    const designated = !!epcSince && !!f.epFiling && f.epFiling >= epcSince;
    if (designated && trValidity !== "invalid" && trValidity !== "expired") {
      if (!f.epGrant) {
        add("EP_VALIDATION_POSSIBLE");
        out.route = "EP validation after grant";
        out.notes.push("No EP grant published in the family data: if the EP patent is granted, it can be validated in Türkiye.");
        if (f.epFiling) out.potentialEnd = { date: addMonths(f.epFiling, 240), exact: true };
      } else {
        const validationEnd = j?.epc?.validationMonths ? addMonths(f.epGrant, j.epc.validationMonths) : null;
        if (validationEnd && validationEnd >= today) {
          add("EP_VALIDATION_POSSIBLE");
          deadline(validationEnd);
          out.route = "EP validation";
          out.notes.push(`EP grant published ${formatDate(f.epGrant)}; validation period ends ${formatDate(validationEnd)} (period not verified in this registry version).`);
        } else {
          add("NO_NATIONAL_RECORD_FOUND");
          out.notes.push(`EP granted ${formatDate(f.epGrant)}; the library does not state a Turkish validation — check TÜRKPATENT.`);
        }
        if (f.epFiling) out.potentialEnd = { date: addMonths(f.epFiling, 240), exact: true };
      }
    }
  }

  const members = membersIn(f, country);
  const direct = members.filter((a) => a.relation === "direct");
  const alive = direct.filter((a) => a.status.code === "granted" || PENDING.has(a.status.code));
  if (direct.length) {
    add("NATIONAL_FILING_CONFIRMED");
    out.route = "National application on record";
    out.notes.push(direct.map((a) => `${a.applicationNumber}: ${a.status.label}`).join(" · "));
    const pending = alive.filter((a) => PENDING.has(a.status.code) && a.status.code !== "undetermined");
    if (pending.length) {
      add("DIVISIONAL_POSSIBLE");
      out.notes.push("A pending application may give rise to divisional applications (term from the parent's filing date).");
    }
    const t = alive.map((a) => a.termEnd).filter((d): d is string => !!d).sort().at(-1);
    if (t) out.potentialEnd = { date: t, exact: true };
    return out;
  }
  if (members.length) out.notes.push(`Related family member(s) on record (other application): ${members.map((a) => a.applicationNumber).join(", ")}.`);

  // PCT national phase.
  const pct = f.pct;
  if (pct?.filingDate) {
    const priority = pct.priorityDate ?? pct.filingDate;
    if (!pctAvailable(country, pct.filingDate)) {
      add("NOT_APPLICABLE");
      out.notes.push(
        j?.pctSince
          ? `Not bound by the PCT on the international filing date ${formatDate(pct.filingDate)} (bound since ${formatDate(j.pctSince)}).`
          : "Not a PCT contracting state: no national phase.",
      );
    } else {
      const d = nationalPhaseDeadline(country, priority, pct.filingDate)!;
      out.basis = `${d.basis} · registry ${REGISTRY_VERSION}`;
      const pctEnd = addMonths(pct.filingDate, 240);
      if (d.date >= today) {
        add("PCT_NATIONAL_PHASE_OPEN");
        deadline(d.date);
        out.route = `PCT national phase (${d.months} months)`;
        out.potentialEnd = { date: pctEnd, exact: true };
      } else if (d.lateEntry && d.lateEntry >= today) {
        add("PCT_NATIONAL_PHASE_OPEN");
        deadline(d.lateEntry);
        out.route = "PCT national phase — late entry against a fee";
        out.potentialEnd = { date: pctEnd, exact: true };
      } else {
        add("ENTRY_WINDOW_CLOSED");
        if (d.reinstatementUntil && d.reinstatementUntil >= today) {
          add("RESTORATION_POSSIBLE");
          deadline(d.reinstatementUntil);
          out.route = "Reinstatement of the national phase (PCT Rule 49.6)";
          out.notes.push(`Only if the conditions are met (unintentional / due care, request within 2 months of removal of the cause); latest ${formatDate(d.reinstatementUntil)}.`);
          out.potentialEnd = { date: pctEnd, exact: true };
        }
        if (addMonths(d.lateEntry ?? d.date, REPORTING_DELAY_MONTHS) >= today) {
          add("REPORTING_DELAY_POSSIBLE");
          out.notes.push("The deadline passed recently: a national entry may exist and not be reported in the EPO data yet.");
          out.potentialEnd ??= { date: pctEnd, exact: true };
        }
        if (!out.states.includes("RESTORATION_POSSIBLE") && !out.states.includes("REPORTING_DELAY_POSSIBLE")) add("NO_NATIONAL_RECORD_FOUND");
      }
    }
  }

  // Paris Convention: a direct filing claiming the first filing's priority.
  const first = pct?.priorityDate ?? f.epFiling;
  if (first) {
    const paris = parisPriorityDeadline(country, first);
    if (paris && paris >= today) {
      add("PARIS_PRIORITY_WINDOW_OPEN");
      deadline(paris);
      if (out.route === "—") out.route = "Direct national filing claiming priority (Paris Convention)";
      // Filing date unknown: the latest possible end is the end of the priority year + 20 years.
      out.potentialEnd ??= { date: addMonths(paris, 240), exact: false };
    }
  }
  if (!out.states.length) add(pct ? "NO_NATIONAL_RECORD_FOUND" : "INSUFFICIENT_DATA_COVERAGE");
  if (!pct && !out.states.includes("PARIS_PRIORITY_WINDOW_OPEN")) out.notes.push("No PCT application in the family data.");
  return out;
}
