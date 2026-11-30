/**
 * Manual mode input model. Dates are kept as typed (DD.MM.YYYY) so the form
 * never loses user input; they are parsed when computing.
 */

export type OdOutcome = "" | "rejected" | "maintained-amended" | "revoked";
export type BoardOutcome = "" | "dismissed" | "remitted" | "revoked" | "maintained-amended" | "maintained-granted" | "withdrawn";
export type AppellantRole = "" | "proprietor" | "opponent";

export interface ManualOpposition {
  id: string;
  opponent: string;
  representative: string;
  filingDate: string;
}

export interface ManualOdRound {
  id: string;
  summonsDispatchDate: string;
  /** Final date for written submissions (Rule 116(1) EPC) as set in the summons. */
  rule116Date: string;
  hearingDate: string;
  hearingHeld: boolean;
  outcome: OdOutcome;
  /** Date the written decision bears (dispatch). */
  decisionDate: string;
  /** Optional: actual notification date, if known. */
  notificationDate: string;
  /** Interlocutory decision (amended form): Rule 82(2) communication dispatch date. */
  rule82Date: string;
}

export interface ManualAppeal {
  id: string;
  caseNumber: string;
  appellantRole: AppellantRole;
  appellantName: string;
  noticeDate: string;
  groundsDate: string;
  /** Date the statement of grounds was notified to the respondent (starts RPBA Art. 12(1)(c) period). */
  groundsNotifiedDate: string;
  summonsDispatchDate: string;
  hearingDate: string;
  hearingHeld: boolean;
  outcome: BoardOutcome;
  decisionDate: string;
  /** Date the written decision of the Board bears (dispatch) — starts the Art. 112a(4) period. */
  dispatchDate: string;
  notificationDate: string;
  /** Petition for review filed (Art. 112a EPC). */
  petitionDate: string;
}

export interface ManualCustomLimit {
  id: string;
  label: string;
  /** Date of the communication setting the time limit. */
  communicationDate: string;
  months: string;
  /** Date the act was performed (optional) — marks the limit as met. */
  doneDate: string;
}

export interface ManualCase {
  publicationNumber: string;
  title: string;
  proprietor: string;
  /** Date of publication of the mention of grant (B1). */
  grantDate: string;
  oppositions: ManualOpposition[];
  odRounds: ManualOdRound[];
  appeals: ManualAppeal[];
  customLimits: ManualCustomLimit[];
}

let counter = 0;
export function newId(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter}`;
}

export const emptyOpposition = (): ManualOpposition => ({ id: newId("opp"), opponent: "", representative: "", filingDate: "" });
export const emptyOdRound = (): ManualOdRound => ({
  id: newId("od"),
  summonsDispatchDate: "",
  rule116Date: "",
  hearingDate: "",
  hearingHeld: false,
  outcome: "",
  decisionDate: "",
  notificationDate: "",
  rule82Date: "",
});
export const emptyAppeal = (): ManualAppeal => ({
  id: newId("app"),
  caseNumber: "",
  appellantRole: "",
  appellantName: "",
  noticeDate: "",
  groundsDate: "",
  groundsNotifiedDate: "",
  summonsDispatchDate: "",
  hearingDate: "",
  hearingHeld: false,
  outcome: "",
  decisionDate: "",
  dispatchDate: "",
  notificationDate: "",
  petitionDate: "",
});
export const emptyCustomLimit = (): ManualCustomLimit => ({
  id: newId("lim"),
  label: "",
  communicationDate: "",
  months: "4",
  doneDate: "",
});

export function emptyCase(publicationNumber = ""): ManualCase {
  return {
    publicationNumber,
    title: "",
    proprietor: "",
    grantDate: "",
    oppositions: [],
    odRounds: [],
    appeals: [],
    customLimits: [],
  };
}
