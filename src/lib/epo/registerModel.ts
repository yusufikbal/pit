/**
 * Intermediate, source-faithful representation of OPS Register data.
 * The XML parser produces this; the normalization services turn it into the
 * PIT domain model. No interpretation happens at this layer.
 */
import type { ISODate, Party } from "../types";

export interface RawDocumentId {
  country: string | null;
  docNumber: string | null;
  kind: string | null;
  date: ISODate | null;
  /** change-gazette-num of the reference (European Patent Bulletin issue), when present. */
  gazette?: string | null;
}

export interface RawProceduralStep {
  id: string | null;
  code: string | null; // e.g. "OPPO", "ODEC"
  phase: string | null; // procedure-step-phase attribute: "examination" | "opposition" | "appeal" | ...
  texts: { type: string | null; text: string }[];
  dates: { type: string | null; date: ISODate }[];
  result: string | null;
  /** Free-form extra values found on the step (e.g. appeal number). */
  extras: Record<string, string>;
}

export interface RawEvent {
  id: string | null;
  code: string | null; // e.g. "EPIDOSNOPE2"
  date: ISODate | null;
  text: string | null;
  gazetteNumber: string | null;
  gazetteDate: ISODate | null;
}

export interface RawOpponent extends Party {
  sequence: number | null;
  status: string | null;
  statusDate: ISODate | null;
  filingDate: ISODate | null;
  representative: Party | null;
}

export interface RawAppeal {
  caseNumber: string | null; // appeal-num, e.g. "T0844/18-3308"
  phase: string | null; // appeal-phase: examination | opposition | limitation | revocation
  filingDate: ISODate | null; // date of filing of the notice of appeal
  statementOfGroundsDate: ISODate | null;
  decisionDispatchDate: ISODate | null;
  interlocutoryRevisionDate: ISODate | null;
  appealFeeDate: ISODate | null;
  decisionDate: ISODate | null; // ep-appeal-result/@date
  result: string | null; // ep-appeal-result text, e.g. "APPEAL OF PROPRIETOR REJECTED"
  texts: string[];
}

export interface RawPetition {
  number: string | null; // e.g. "R0006/25"
  appealNumber: string | null;
  petitioner: string | null; // e.g. "APPR"
  filingDate: ISODate | null;
  decisionDate: ISODate | null;
  decisionText: string | null;
}

export interface RawStatus {
  code: string | null;
  text: string;
  date: ISODate | null;
}

export interface RawRegister {
  applicationRef: RawDocumentId | null;
  publications: RawDocumentId[];
  titles: { lang: string | null; text: string }[];
  /** After grant the Register lists the proprietor(s) as applicants. */
  applicants: Party[];
  priorities: RawDocumentId[];
  grantDate: ISODate | null; // "date of grant" (mention of grant) if present explicitly
  statuses: RawStatus[];
  opponents: RawOpponent[];
  oppositionNotFiledDate: ISODate | null;
  oppositionNotFiledPresent: boolean;
  oppositionRejectedDate: ISODate | null;
  oppositionTerminatedDate: ISODate | null;
  oppositionDataPresent: boolean;
  revocationDate: ISODate | null;
  maintainedAmendedDate: ISODate | null;
  appeals: RawAppeal[];
  /** Petitions for review (not covered by the verified OPS fixtures; populated by demo data only). */
  petitions: RawPetition[];
  proceduralSteps: RawProceduralStep[];
  events: RawEvent[];
  /** Constituents present in the parsed response(s). */
  constituentsPresent: { biblio: boolean; proceduralSteps: boolean; events: boolean };
}

export function emptyRawRegister(): RawRegister {
  return {
    applicationRef: null,
    publications: [],
    titles: [],
    applicants: [],
    priorities: [],
    grantDate: null,
    statuses: [],
    opponents: [],
    oppositionNotFiledDate: null,
    oppositionNotFiledPresent: false,
    oppositionRejectedDate: null,
    oppositionTerminatedDate: null,
    oppositionDataPresent: false,
    revocationDate: null,
    maintainedAmendedDate: null,
    appeals: [],
    petitions: [],
    proceduralSteps: [],
    events: [],
    constituentsPresent: { biblio: false, proceduralSteps: false, events: false },
  };
}
