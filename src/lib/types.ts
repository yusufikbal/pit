/**
 * PIT domain model.
 *
 * Two kinds of information are kept strictly apart:
 *  - EPO data: values taken from the European Patent Register (via OPS).
 *  - PIT-derived data: classifications or calculations made by PIT from EPO
 *    data (e.g. legal status classification, computed opposition deadline).
 *
 * Every value that is not present in the source is `null` and rendered as
 * "Not available". Nothing is guessed.
 */

export type ISODate = string; // YYYY-MM-DD

/** Where a piece of information comes from. */
export type Provenance = "epo" | "pit-derived";

export interface SourceReference {
  /** Human-readable label, e.g. "European Patent Register — procedural step OPPO". */
  label: string;
  /** Link to the original source (register page, document list, BoA decision). */
  url: string | null;
  /** The EPO record this value was taken from, e.g. "procedural-step:OPPO", "event:EPIDOSNOPE2". */
  recordId?: string | null;
  /** EPO code of the underlying record (procedural step code / event code / status code). */
  code?: string | null;
}

export interface Party {
  name: string;
  address?: string | null;
  country?: string | null;
}

export interface Opponent extends Party {
  sequence: number | null;
  representative: Party | null;
  /** Date the notice of opposition was filed (EPO data). */
  dateOfOpposition: ISODate | null;
  /** Status attribute of the opponent record, as provided by the EPO (e.g. "withdrawn"). */
  epoStatus: string | null;
}

export type OppositionOutcome =
  | "rejected" // Art. 101(2) EPC — opposition rejected, patent maintained as granted
  | "maintained-amended" // Art. 101(3)(a) EPC
  | "revoked" // Art. 101(2)/(3)(b) EPC
  | "unknown";

export interface OppositionDecision {
  date: ISODate | null;
  outcome: OppositionOutcome;
  /** Raw EPO text the outcome was derived from. */
  sourceText: string | null;
  source: SourceReference | null;
}

export interface Opposition {
  /** All opponents of the same opposition proceedings (one proceedings per patent). */
  opponents: Opponent[];
  grounds: string[]; // only if explicitly present in source data
  proprietorResponseDate: ISODate | null;
  preliminaryOpinionDate: ISODate | null;
  oralProceedings: Hearing[];
  decisions: OppositionDecision[];
  /** PIT-derived status of the opposition proceedings. */
  status: LegalStatusCode;
  sources: SourceReference[];
}

export interface Hearing {
  date: ISODate;
  /** "scheduled" = future/announced; "held" = EPO data confirms it took place; "unknown" = date in the past but not confirmed. */
  state: "scheduled" | "held" | "cancelled" | "unknown";
  source: SourceReference | null;
}

export type AppealOutcome =
  | "dismissed"
  | "remitted"
  | "revoked" // board revoked the patent
  | "maintained-amended"
  | "maintained-granted"
  | "set-aside" // decision under appeal set aside without further detail
  | "withdrawn"
  | "unknown";

export interface AppealFiling {
  noticeDate: ISODate | null;
  feeDate: ISODate | null;
  groundsDate: ISODate | null;
}

/** Petition for review by the Enlarged Board of Appeal (Art. 112a EPC). No suspensive effect (Art. 112a(3)). */
export interface PetitionForReview {
  number: string | null; // e.g. "R 6/25"
  appealCaseNumber: string | null;
  petitioner: string | null;
  filingDate: ISODate | null;
  decisionDate: ISODate | null;
  decisionText: string | null;
  status: "pending" | "decided";
  source: SourceReference | null;
}

export interface Appeal {
  caseNumber: string | null; // e.g. "T 1234/21"
  /** Raw appeal number as published, e.g. "T0844/18-3308". */
  rawCaseNumber: string | null;
  board: string | null; // e.g. "3.3.08"
  /** appeal-phase attribute: examination | opposition | limitation | revocation */
  phase: string | null;
  appellantRole: "proprietor" | "opponent" | "applicant" | null;
  appellants: Party[];
  respondents: Party[];
  /** True if appellants/respondents were derived by PIT from the appellant role (not listed by name in the source). */
  partiesDerived: boolean;
  interlocutoryRevisionDate: ISODate | null;
  decisionDispatchDate: ISODate | null;
  /** Individual appeals filed under this case number (several parties may appeal the same decision). */
  filings: AppealFiling[];
  dateOfFiling: ISODate | null;
  statementOfGroundsDate: ISODate | null;
  communications: { date: ISODate; text: string; source: SourceReference | null }[];
  preliminaryOpinionDate: ISODate | null;
  oralProceedings: Hearing[];
  decision: {
    date: ISODate | null;
    outcome: AppealOutcome;
    sourceText: string | null;
    source: SourceReference | null;
  } | null;
  withdrawnDate: ISODate | null;
  /** PIT-derived status of this appeal. */
  status: "pending" | "decided" | "withdrawn" | "unknown";
  /** Link to the EPO Boards of Appeal decisions search (exact decision URLs cannot be built reliably). */
  decisionSearchUrl: string | null;
  sources: SourceReference[];
}

export type LegalStatusCode =
  | "NO_OPPOSITION_FILED"
  | "OPPOSITION_PERIOD_OPEN"
  | "OPPOSITION_PENDING"
  | "OPPOSITION_REJECTED"
  | "MAINTAINED_AS_GRANTED"
  | "MAINTAINED_AS_AMENDED"
  | "REVOKED_APPEAL_PERIOD_OPEN"
  | "APPEAL_PENDING"
  | "APPEAL_WITHDRAWN"
  | "APPEAL_DISMISSED"
  | "REMITTED_TO_OPPOSITION_DIVISION"
  | "FINALLY_REVOKED"
  | "UNDER_EXAMINATION"
  | "GRANT_INTENDED"
  | "APPLICATION_PUBLISHED"
  | "APPLICATION_REFUSED"
  | "APPLICATION_WITHDRAWN"
  | "UNKNOWN";

export interface LegalStatus {
  code: LegalStatusCode;
  label: string;
  /** Always "pit-derived": the classification is made by PIT, not by the EPO. */
  provenance: "pit-derived";
  /** True when the classification is backed by explicit EPO records. */
  verified: boolean;
  /** Explanation of how the classification was reached. */
  reasoning: string[];
  /** Short secondary line, e.g. effect of an appeal dismissal. */
  detail: string | null;
  /** Raw status text published by the EPO in the Register (kept separately). */
  epoStatusText: string | null;
  /**
   * While an appeal is pending: the opposition outcome and the appeal status as
   * two separate lines (shown instead of the single label).
   */
  breakdown?: { oppositionOutcome: string; decisionDate: ISODate | null; appealStatus: string } | null;
}

export type TimelinePhase = "grant" | "opposition" | "appeal" | "other";

export type TimelineEventType =
  | "PATENT_GRANTED"
  | "OPPOSITION_FILED"
  | "OPPOSITION_DEADLINE"
  | "NO_OPPOSITION_FILED"
  | "PROPRIETOR_RESPONSE"
  | "PRELIMINARY_OPINION"
  | "ORAL_PROCEEDINGS_SCHEDULED"
  | "ORAL_PROCEEDINGS_HELD"
  | "OPPOSITION_DIVISION_DECISION"
  | "PATENT_MAINTAINED_AS_GRANTED"
  | "PATENT_MAINTAINED_AS_AMENDED"
  | "PATENT_REVOKED"
  | "OPPOSITION_WITHDRAWN"
  | "NOTICE_OF_APPEAL"
  | "STATEMENT_OF_GROUNDS"
  | "BOARD_COMMUNICATION"
  | "APPEAL_ORAL_PROCEEDINGS"
  | "APPEAL_ORAL_PROCEEDINGS_SCHEDULED"
  | "BOARD_DECISION"
  | "APPEAL_WITHDRAWN"
  | "CASE_REMITTED"
  | "FINAL_DECISION"
  | "OTHER";

/** Visual tone of a node. */
export type TimelineTone = "grant" | "opposition" | "appeal" | "positive" | "negative" | "neutral";

export interface TimelineEvent {
  id: string;
  type: TimelineEventType;
  date: ISODate;
  /** Which kind of date this is (e.g. "Date of filing", "Date of hearing", "Date of decision"). */
  dateKind: string;
  title: string;
  description: string | null;
  party: string | null;
  phase: TimelinePhase;
  tone: TimelineTone;
  /** Key events are shown in the default "Key Events" mode. */
  key: boolean;
  /** Shown in "All Events". False for summary nodes that All Events replaces with the individual items. */
  inAll: boolean;
  /** Future / announced events (hollow node, dashed connector). */
  scheduled: boolean;
  /** EPO record vs PIT calculation (e.g. opposition deadline). */
  provenance: Provenance;
  source: SourceReference | null;
  /** Grouping, e.g. the appeal case number. */
  group?: string | null;
}

/** An EP publication of the application/patent (EPO data, Register biblio). */
export interface PatentPublication {
  /** e.g. "EP2962690B1" */
  number: string;
  kind: string; // A1, A2, B1, B2, B3 …
  date: ISODate | null;
  /** European Patent Bulletin issue, e.g. "2016/29". */
  bulletin: string | null;
}

export interface Patent {
  publicationNumber: string; // EP3689365B1 (or without kind if unknown)
  applicationNumber: string | null;
  title: string | null;
  proprietors: Party[];
  filingDate: ISODate | null;
  priorityDate: ISODate | null;
  grantDate: ISODate | null;
  /** PIT-derived: grant date + 9 months (Art. 99(1) EPC). */
  oppositionDeadline: ISODate | null;
  registerUrl: string;
  documentListUrl: string | null;
  /** EP publications (A/B documents), oldest first. Empty when not available. */
  publications: PatentPublication[];
  /** States the validation fee was paid for (Register step VAPT), e.g. MD, MA. */
  validationStates?: string[];
}

export interface DataQuality {
  /** Fields not available in the source data. */
  missing: string[];
  warnings: string[];
  /** Which OPS register constituents could be retrieved. */
  constituents: { name: string; ok: boolean; message?: string }[];
}

export interface PatentResult {
  query: string;
  normalizedNumber: string;
  patent: Patent;
  status: LegalStatus;
  /** null = data not available (distinct from an empty array = none recorded). */
  oppositions: Opposition | null;
  oppositionDataAvailable: boolean;
  appeals: Appeal[];
  appealDataAvailable: boolean;
  petitions: PetitionForReview[];
  timeline: TimelineEvent[];
  dataQuality: DataQuality;
  retrievedAt: string; // ISO timestamp
  dataSource: "epo-ops" | "demo" | "manual";
  /** For demo data: what the demo is based on (always shown to the user). */
  demo?: { kind: "fictional" | "register-extract"; label: string; note: string } | null;
  /** Calculated procedural time limits (manual mode). */
  deadlines?: Deadline[];
}

export type DeadlineState =
  | "upcoming" // period running
  | "due-soon" // ≤ 14 days left
  | "ended" // period expired, no corresponding act entered
  | "met" // corresponding act entered within the period
  | "late"; // corresponding act entered after the period

export interface Deadline {
  id: string;
  label: string;
  /** Legal basis, e.g. "Art. 108 EPC". */
  legalBasis: string;
  phase: TimelinePhase;
  /** What triggers the period, e.g. "Notification of the Opposition Division decision". */
  trigger: { label: string; date: ISODate };
  /** How the start date was determined (deemed notification rule). */
  startBasis: string | null;
  /** Period, e.g. "2 months". Null for dates set by the EPO (e.g. Rule 116 date). */
  period: string | null;
  /** Expiry before Rule 134(1) EPC weekend extension. */
  rawDate: ISODate;
  dueDate: ISODate;
  extended: boolean;
  state: DeadlineState;
  daysRemaining: number;
  metBy: { label: string; date: ISODate } | null;
  /** Who may/must act, and other notes. */
  note: string | null;
  group: string | null;
}

export type ApiErrorCode =
  | "INVALID_PATENT_NUMBER"
  | "PATENT_NOT_FOUND"
  | "EPO_API_UNAVAILABLE"
  | "RATE_LIMIT_EXCEEDED"
  | "AUTHENTICATION_ERROR"
  | "CREDENTIALS_MISSING"
  | "NOT_IN_DEMO"
  | "DEMO_DISABLED"
  | "CLAIMS_NOT_AVAILABLE"
  | "AUTH_REQUIRED"
  | "TIMEOUT"
  | "INTERNAL_ERROR";

export interface ApiErrorBody {
  code: ApiErrorCode;
  message: string;
  retryAfterSeconds?: number;
}

export type ApiResponse = { ok: true; data: PatentResult } | { ok: false; error: ApiErrorBody };

/** One claim of a published claim set (EPO full text, numbering as published). */
export interface Claim {
  number: number;
  text: string;
  /** Claims this claim refers back to (PIT-derived from the wording). */
  refersTo: number[];
  /** PIT-derived: the claim does not refer to another claim. */
  independent: boolean;
}

/** Image embedded in the claims (formula, table), referenced in the text as [[IMG:n]]. */
export interface ClaimImage {
  id: string | null;
  /** File name in the EPO publication, e.g. "imgb0001.tif". */
  file: string | null;
  /** img-content attribute, e.g. "chem", "math", "table". */
  content: string | null;
  width: string | null;
  height: string | null;
}

export interface ClaimSet {
  /** Language of the claims as delivered by the EPO, e.g. "EN", "DE", "FR". */
  lang: string;
  claims: Claim[];
  /** Inline images, indexed by the [[IMG:n]] markers in the claim texts. */
  images: ClaimImage[];
}

/** Claims of one EP publication, retrieved from OPS published-data (full text). */
export interface ClaimsDocument {
  /** e.g. "EP2962690B1" */
  publicationNumber: string;
  kind: string;
  /** English claims (or, if the EPO has no English text, the language of the publication). */
  set: ClaimSet;
  /** Languages the EPO delivered (only `set` is passed on). */
  availableLanguages: string[];
  retrievedAt: string;
  dataSource: "epo-ops";
}

export type ClaimsApiResponse = { ok: true; data: ClaimsDocument } | { ok: false; error: ApiErrorBody };
