/**
 * PIT legal status classification for EP opposition / appeal proceedings.
 *
 * Principles (see README "Legal accuracy"):
 *  - The classification is PIT-derived and always labelled as such.
 *  - Appeals have suspensive effect (Art. 106(1) EPC): while an appeal against
 *    an Opposition Division decision is pending, that decision is NOT final.
 *    A patent revoked by the OD with a pending appeal is never "finally revoked".
 *  - A dismissed appeal is not automatically a revocation: its effect depends
 *    on the decision under appeal and on the current file state.
 *  - Only the opposition/appeal procedural status is classified here. National
 *    validity (lapses, national courts, UPC) is out of scope.
 *  - When the source data does not allow a safe conclusion, the result is
 *    UNKNOWN ("Status could not be verified") — never a guess.
 */
import { addMonths, compareIso } from "../dates";
import type {
  Appeal,
  ISODate,
  LegalStatus,
  LegalStatusCode,
  OppositionDecision,
  OppositionOutcome,
} from "../types";

export const LEGAL_STATUS_LABELS: Record<LegalStatusCode, string> = {
  NO_OPPOSITION_FILED: "No Opposition Filed",
  OPPOSITION_PERIOD_OPEN: "Opposition Period Open",
  OPPOSITION_PENDING: "Opposition Pending",
  OPPOSITION_REJECTED: "Opposition Rejected",
  MAINTAINED_AS_GRANTED: "Patent Maintained as Granted",
  MAINTAINED_AS_AMENDED: "Patent Maintained as Amended",
  REVOKED_APPEAL_PERIOD_OPEN: "Patent Revoked — Appeal Period Open",
  APPEAL_PENDING: "Appeal Pending",
  APPEAL_WITHDRAWN: "Appeal Withdrawn",
  APPEAL_DISMISSED: "Appeal Dismissed",
  REMITTED_TO_OPPOSITION_DIVISION: "Remitted to Opposition Division",
  FINALLY_REVOKED: "Patent Finally Revoked",
  UNDER_EXAMINATION: "Application Under Examination",
  GRANT_INTENDED: "Grant Intended",
  APPLICATION_PUBLISHED: "Application Published",
  APPLICATION_REFUSED: "Application Refused",
  APPLICATION_WITHDRAWN: "Application Withdrawn",
  UNKNOWN: "Procedural Status Unknown",
};

export const UNVERIFIED_TEXT = "Status could not be verified";

/**
 * Window after an OD decision during which PIT treats the appeal period as
 * possibly open. Art. 108 EPC: notice of appeal within 2 months of
 * notification of the written decision. The Register date of a decision may
 * precede notification (e.g. decision announced at oral proceedings, written
 * reasons despatched later), so PIT uses a conservative window.
 */
export const APPEAL_WINDOW_MONTHS = 4;

export interface ClassificationInput {
  today: ISODate;
  grantDate: ISODate | null;
  oppositionDeadline: ISODate | null;
  /** true = at least one opposition recorded; false = none recorded; null = unknown */
  oppositionFiled: boolean | null;
  /** EPO explicitly reports that no opposition was filed within the time limit. */
  noOppositionEvidence: boolean;
  odDecisions: OppositionDecision[];
  appeals: Appeal[];
  /** Opposition proceedings terminated/closed without a recorded decision. */
  oppositionClosedWithoutDecision?: { date: ISODate | null; text: string } | null;
  /** EPO register status text, e.g. "The patent has been revoked". */
  epoStatusText: string | null;
  /** date-of-revocation recorded in the Register biblio, if any. */
  revocationDate?: ISODate | null;
  /**
   * "manual": data entered by the user. The entered decision outcomes are taken
   * as given (the decision under appeal is known), and the exact appeal period
   * end (appealPeriodEnd) replaces the conservative window. Results are never
   * marked as EPO-verified by the caller.
   */
  mode?: "register" | "manual";
  /** Exact end of the Art. 108 EPC period for the latest OD decision, if known. */
  appealPeriodEnd?: ISODate | null;
  /** Appeals against decisions of the Examining Division (pre-grant). */
  examinationAppeals?: Appeal[];
}

/** Pre-grant stage: no European patent yet, so no opposition (Art. 99 EPC). Classified from the Register status. */
const PRE_GRANT: { re: RegExp; code: LegalStatusCode; note: string }[] = [
  {
    re: /refused/i,
    code: "APPLICATION_REFUSED",
    note: "The Examining Division refused the application. The refusal can be appealed within two months of notification of the decision (Art. 108 EPC); PIT does not determine whether the refusal has become final.",
  },
  {
    re: /withdrawn/i,
    code: "APPLICATION_WITHDRAWN",
    note: "The application has been withdrawn or is deemed to be withdrawn. Depending on the reason, further processing or re-establishment of rights may still be available (Art. 121, 122 EPC).",
  },
  { re: /grant of (the )?patent is intended|intention to grant/i, code: "GRANT_INTENDED", note: "The Examining Division has issued a communication under Rule 71(3) EPC." },
  { re: /examination is in progress|request for examination (was|has been) made/i, code: "UNDER_EXAMINATION", note: "The application is being examined by the Examining Division." },
  { re: /published|international publication/i, code: "APPLICATION_PUBLISHED", note: "The application has been published; examination has not started yet." },
];

const OUTCOME_TEXT: Record<OppositionOutcome, string> = {
  rejected: "opposition rejected (patent maintained as granted)",
  "maintained-amended": "patent maintained in amended form",
  revoked: "patent revoked",
  unknown: "outcome not available",
};

/** Opposition Division outcome as a short heading, for the opposition/appeal breakdown. */
export const OPPOSITION_OUTCOME_LABEL: Record<OppositionOutcome, string> = {
  rejected: "Opposition rejected",
  "maintained-amended": "Patent maintained in amended form",
  revoked: "Patent revoked",
  unknown: "Not available",
};

export const APPEAL_ONGOING = "Appeal proceedings ongoing";

function make(
  code: LegalStatusCode,
  verified: boolean,
  reasoning: string[],
  epoStatusText: string | null,
  detail: string | null = null,
  breakdown: LegalStatus["breakdown"] = null,
): LegalStatus {
  return {
    breakdown,
    code,
    label: LEGAL_STATUS_LABELS[code],
    provenance: "pit-derived",
    verified,
    reasoning,
    // For an unknown status, say why: the most specific reason is the last one given.
    detail: detail ?? (verified ? null : code === "UNKNOWN" ? `${UNVERIFIED_TEXT}. ${reasoning.at(-1) ?? ""}`.trim() : null),
    epoStatusText,
  };
}

const epoSaysRevoked = (t: string | null) => !!t && /revoked/i.test(t);
const epoSaysMaintainedAmended = (t: string | null) =>
  !!t && /maintained.*amended|amended form/i.test(t);
const epoSaysOppositionClosedOrNone = (t: string | null) =>
  !!t && /no opposition filed/i.test(t);

function appealIsPending(a: Appeal) {
  return a.status === "pending";
}

/** Codes that already say what a revocation means for the patent (final, or not final yet). */
const REVOCATION_HANDLED: LegalStatusCode[] = ["FINALLY_REVOKED", "APPEAL_PENDING", "REVOKED_APPEAL_PERIOD_OPEN", "REMITTED_TO_OPPOSITION_DIVISION"];

/**
 * The Register sets its status to "Patent revoked" once a revocation has taken effect. The decision
 * itself is not always recorded as an outcome, so without this step such a patent would still be shown
 * as "Opposition Pending" or as maintained.
 */
export function classifyLegalStatus(input: ClassificationInput): LegalStatus {
  const status = classifyFromProceedings(input);
  const { grantDate, epoStatusText } = input;
  if (!grantDate || input.mode === "manual" || !epoSaysRevoked(epoStatusText)) return status;
  if (REVOCATION_HANDLED.includes(status.code) || input.appeals.some(appealIsPending)) return status;
  const byProprietor = /by (the )?proprietor/i.test(epoStatusText!);
  return make(
    "FINALLY_REVOKED",
    true,
    [`Register status: "${epoStatusText}"${input.revocationDate ? ` (date of revocation ${input.revocationDate})` : ""}; no appeal is pending.`],
    epoStatusText,
    byProprietor ? "Revoked at the request of the proprietor (Art. 105a EPC)" : null,
  );
}

function classifyFromProceedings(input: ClassificationInput): LegalStatus {
  const { today, grantDate, oppositionDeadline, epoStatusText } = input;
  const reasoning: string[] = [];

  if (!grantDate) {
    const noOpp = "No European patent has been granted yet; an opposition (Art. 99 EPC) is only possible after grant.";
    const pendingExamAppeal = (input.examinationAppeals ?? []).find((a) => a.status === "pending");
    if (pendingExamAppeal) {
      return make(
        "APPEAL_PENDING",
        true,
        [
          noOpp,
          `Appeal${pendingExamAppeal.caseNumber ? ` ${pendingExamAppeal.caseNumber}` : ""} against a decision of the Examining Division is pending; it has suspensive effect (Art. 106(1) EPC).`,
        ],
        epoStatusText,
        "Appeal against a decision of the Examining Division",
      );
    }
    const match = epoStatusText ? PRE_GRANT.find((p) => p.re.test(epoStatusText)) : undefined;
    if (match) {
      return make(match.code, true, [noOpp, match.note, `Register status: "${epoStatusText}".`], epoStatusText, "Not granted");
    }
    return make(
      "UNKNOWN",
      false,
      [noOpp, epoStatusText ? `The Register status "${epoStatusText}" is not one PIT classifies.` : "No Register status is available."],
      epoStatusText,
    );
  }

  const decisions = [...input.odDecisions].sort((a, b) => compareIso(a.date, b.date));
  const appeals = [...input.appeals].sort((a, b) => compareIso(a.dateOfFiling, b.dateOfFiling));

  // ── No opposition recorded ──────────────────────────────────────────────
  if (input.oppositionFiled === false && decisions.length === 0 && appeals.length === 0) {
    if (oppositionDeadline && compareIso(today, oppositionDeadline) <= 0) {
      return make(
        "OPPOSITION_PERIOD_OPEN",
        true,
        [
          `Mention of grant: ${grantDate}. Opposition period (9 months, Art. 99(1) EPC) ends ${oppositionDeadline} (PIT calculation, subject to Rule 134 EPC).`,
          "No opposition is recorded in the Register so far. Oppositions filed recently may not yet be recorded.",
        ],
        epoStatusText,
      );
    }
    if (input.noOppositionEvidence || epoSaysOppositionClosedOrNone(epoStatusText)) {
      return make(
        "NO_OPPOSITION_FILED",
        true,
        ["The Register explicitly records that no opposition was filed within the time limit."],
        epoStatusText,
      );
    }
    return make(
      "NO_OPPOSITION_FILED",
      false,
      [
        "The opposition period has expired and no opposition is recorded in the retrieved Register data.",
        "No explicit EPO record (\"no opposition filed\") was found; the classification is derived from the absence of opposition data.",
      ],
      epoStatusText,
      "Derived from absence of opposition records",
    );
  }

  if (input.oppositionFiled === null && decisions.length === 0 && appeals.length === 0) {
    return make(
      "UNKNOWN",
      false,
      ["Opposition data could not be retrieved from the Register."],
      epoStatusText,
    );
  }

  // ── Opposition filed, appeals considered ────────────────────────────────
  const latestDecision = decisions.at(-1) ?? null;

  // A remittal after the latest OD decision re-opens first-instance proceedings.
  const remittals = appeals.filter(
    (a) => a.decision?.outcome === "remitted" && a.decision.date,
  );
  const latestRemittal = remittals.sort((a, b) => compareIso(a.decision!.date, b.decision!.date)).at(-1);
  if (
    latestRemittal &&
    (!latestDecision || compareIso(latestRemittal.decision!.date, latestDecision.date) > 0)
  ) {
    return make(
      "REMITTED_TO_OPPOSITION_DIVISION",
      true,
      [
        `Board of Appeal${latestRemittal.caseNumber ? ` (${latestRemittal.caseNumber})` : ""} remitted the case to the Opposition Division on ${latestRemittal.decision!.date}.`,
        "No later Opposition Division decision is recorded; first-instance proceedings are continuing.",
      ],
      epoStatusText,
    );
  }

  if (!latestDecision) {
    const pendingAppeals = appeals.filter(appealIsPending);
    if (pendingAppeals.length > 0) {
      // Appeal without a recorded OD decision: data incomplete.
      return make(
        "APPEAL_PENDING",
        false,
        [
          "An appeal is recorded as pending, but the Opposition Division decision under appeal is not available in the retrieved data.",
          "Art. 106(1) EPC: the appeal has suspensive effect.",
        ],
        epoStatusText,
        "Decision under appeal not available",
        { oppositionOutcome: OPPOSITION_OUTCOME_LABEL.unknown, decisionDate: null, appealStatus: APPEAL_ONGOING },
      );
    }
    if (input.oppositionClosedWithoutDecision && /has been granted/i.test(epoStatusText ?? "")) {
      return make(
        "MAINTAINED_AS_GRANTED",
        true,
        [
          `Opposition proceedings terminated${input.oppositionClosedWithoutDecision.date ? ` on ${input.oppositionClosedWithoutDecision.date}` : ""} without a decision on the patent; Register status: "${epoStatusText}".`,
        ],
        epoStatusText,
        "Opposition proceedings terminated without a decision on the merits",
      );
    }
    if (input.oppositionClosedWithoutDecision) {
      return make(
        "UNKNOWN",
        false,
        [
          `Opposition proceedings recorded as closed/terminated${input.oppositionClosedWithoutDecision.date ? ` on ${input.oppositionClosedWithoutDecision.date}` : ""} without a recorded decision ("${input.oppositionClosedWithoutDecision.text}").`,
        ],
        epoStatusText,
      );
    }
    return make(
      "OPPOSITION_PENDING",
      true,
      ["Opposition filed; no Opposition Division decision is recorded."],
      epoStatusText,
    );
  }

  reasoning.push(
    `Latest Opposition Division decision${latestDecision.date ? ` (${latestDecision.date})` : ""}: ${OUTCOME_TEXT[latestDecision.outcome]}.`,
  );

  // Appeals relevant to the latest decision: filed on/after it (or undated filing when only one decision exists).
  const relevant = appeals.filter((a) => {
    if (!a.dateOfFiling || !latestDecision.date) return decisions.length === 1;
    return compareIso(a.dateOfFiling, latestDecision.date) >= 0;
  });

  if (relevant.length > 0) {
    const pending = relevant.filter(appealIsPending);
    const unknown = relevant.filter((a) => a.status === "unknown");
    if (pending.length > 0) {
      return make(
        "APPEAL_PENDING",
        true,
        [
          ...reasoning,
          `${pending.length} appeal(s) pending${pending.map((a) => (a.caseNumber ? ` ${a.caseNumber}` : "")).join(",")}.`,
          "Art. 106(1) EPC: the appeal has suspensive effect; the Opposition Division decision is not final.",
        ],
        epoStatusText,
        `Decision under appeal: ${OUTCOME_TEXT[latestDecision.outcome]} (not final)`,
        {
          oppositionOutcome: OPPOSITION_OUTCOME_LABEL[latestDecision.outcome],
          decisionDate: latestDecision.date,
          appealStatus: APPEAL_ONGOING,
        },
      );
    }
    if (unknown.length > 0) {
      return make("UNKNOWN", false, [...reasoning, "The state of at least one appeal could not be determined."], epoStatusText);
    }

    const decided = relevant.filter((a) => a.status === "decided" && a.decision);
    const outcomes = decided.map((a) => a.decision!.outcome);
    const caseList = relevant.map((a) => a.caseNumber).filter(Boolean).join(", ");

    // Board decided on the merits itself.
    if (outcomes.includes("revoked")) {
      return make(
        "FINALLY_REVOKED",
        true,
        [...reasoning, `Board of Appeal${caseList ? ` (${caseList})` : ""} revoked the patent. Decisions of the Boards are final (subject only to petition for review, Art. 112a EPC).`],
        epoStatusText,
      );
    }
    if (outcomes.includes("maintained-amended")) {
      return make(
        "MAINTAINED_AS_AMENDED",
        true,
        [...reasoning, `Board of Appeal${caseList ? ` (${caseList})` : ""} ordered maintenance of the patent in amended form.`],
        epoStatusText,
      );
    }
    if (outcomes.includes("maintained-granted")) {
      return make(
        "MAINTAINED_AS_GRANTED",
        true,
        [...reasoning, `Board of Appeal${caseList ? ` (${caseList})` : ""} maintained the patent as granted.`],
        epoStatusText,
      );
    }
    if (outcomes.includes("set-aside") || outcomes.includes("unknown")) {
      return make(
        "UNKNOWN",
        false,
        [...reasoning, "A Board of Appeal decision is recorded, but its effect (order) is not available in the source data."],
        epoStatusText,
      );
    }

    const allDismissedOrWithdrawn = relevant.every(
      (a) => a.status === "withdrawn" || a.decision?.outcome === "dismissed" || a.decision?.outcome === "withdrawn",
    );
    if (allDismissedOrWithdrawn) {
      const anyDismissed = relevant.some((a) => a.decision?.outcome === "dismissed");
      const code: LegalStatusCode = anyDismissed ? "APPEAL_DISMISSED" : "APPEAL_WITHDRAWN";
      const effect = `The Opposition Division decision${latestDecision.date ? ` of ${latestDecision.date}` : ""} stands: ${OUTCOME_TEXT[latestDecision.outcome]}.`;

      // A dismissed/withdrawn appeal against a revocation leads to final revocation
      // only when the Register state corroborates it.
      if (latestDecision.outcome === "revoked" && (epoSaysRevoked(epoStatusText) || input.mode === "manual")) {
        return make(
          "FINALLY_REVOKED",
          true,
          [
            ...reasoning,
            `All appeals${caseList ? ` (${caseList})` : ""} ${anyDismissed ? "dismissed" : "withdrawn"}.`,
            effect,
            input.mode === "manual"
              ? "Based on the entered decision outcome and appeal results."
              : `Register status corroborates: "${epoStatusText}".`,
          ],
          epoStatusText,
          `Appeal ${anyDismissed ? "dismissed" : "withdrawn"}; revocation by the Opposition Division became final`,
        );
      }
      if (latestDecision.outcome === "unknown" && epoSaysRevoked(epoStatusText) && input.revocationDate) {
        return make(
          "FINALLY_REVOKED",
          true,
          [
            ...reasoning,
            `All appeals${caseList ? ` (${caseList})` : ""} ${anyDismissed ? "dismissed" : "withdrawn"}; no appeal is pending.`,
            `The Register records a date of revocation (${input.revocationDate}) and the status "${epoStatusText}".`,
          ],
          epoStatusText,
          `Appeal ${anyDismissed ? "dismissed" : "withdrawn"}; revocation recorded in the Register`,
        );
      }
      if (latestDecision.outcome === "unknown") {
        return make(
          code,
          false,
          [...reasoning, `All appeals ${anyDismissed ? "dismissed" : "withdrawn"}, but the outcome of the decision under appeal is not available.`],
          epoStatusText,
          "Effect on the patent: " + UNVERIFIED_TEXT,
        );
      }
      return make(code, true, [...reasoning, effect], epoStatusText, `Effect: ${OUTCOME_TEXT[latestDecision.outcome]}`);
    }

    return make("UNKNOWN", false, [...reasoning, "Appeal outcomes could not be reconciled."], epoStatusText);
  }

  // ── No appeal against the latest OD decision ────────────────────────────
  const windowEnd =
    input.appealPeriodEnd ?? (latestDecision.date ? addMonths(latestDecision.date, APPEAL_WINDOW_MONTHS) : null);
  const periodPossiblyOpen = windowEnd ? compareIso(today, windowEnd) <= 0 : false;

  switch (latestDecision.outcome) {
    case "revoked":
      if (periodPossiblyOpen) {
        return make(
          "REVOKED_APPEAL_PERIOD_OPEN",
          true,
          [
            ...reasoning,
            input.appealPeriodEnd
              ? `No appeal recorded yet. Art. 108 EPC: the period for filing the notice of appeal ends on ${input.appealPeriodEnd} (PIT calculation).`
              : "No appeal recorded yet. Art. 108 EPC: notice of appeal within 2 months of notification of the written decision. The exact notification date is not taken into account; the appeal period may still be open.",
            "Art. 106(1) EPC: an appeal would have suspensive effect. The revocation is not yet final.",
          ],
          epoStatusText,
        );
      }
      if (epoSaysRevoked(epoStatusText)) {
        return make(
          "FINALLY_REVOKED",
          true,
          [...reasoning, "No appeal recorded and the appeal period has expired.", `Register status: "${epoStatusText}".`],
          epoStatusText,
        );
      }
      if (input.mode === "manual") {
        return make(
          "FINALLY_REVOKED",
          true,
          [
            ...reasoning,
            `No appeal entered, and the appeal period (Art. 108 EPC) ended${input.appealPeriodEnd ? ` on ${input.appealPeriodEnd}` : ""}.`,
          ],
          epoStatusText,
        );
      }
      return make(
        "UNKNOWN",
        false,
        [...reasoning, "No appeal recorded, but the Register status does not confirm final revocation."],
        epoStatusText,
      );

    case "rejected":
      if (periodPossiblyOpen) {
        return make(
          "OPPOSITION_REJECTED",
          true,
          [...reasoning, "No appeal recorded yet; the appeal period (Art. 108 EPC) may still be open."],
          epoStatusText,
          "Decision not yet final",
        );
      }
      return make(
        "MAINTAINED_AS_GRANTED",
        true,
        [...reasoning, "No appeal recorded and the appeal period has expired."],
        epoStatusText,
        "Opposition rejected (Art. 101(2) EPC)",
      );

    case "maintained-amended":
      return make(
        "MAINTAINED_AS_AMENDED",
        true,
        [
          ...reasoning,
          periodPossiblyOpen
            ? "No appeal recorded yet; the appeal period (Art. 108 EPC) may still be open."
            : "No appeal recorded and the appeal period has expired.",
        ],
        epoStatusText,
        periodPossiblyOpen ? "Interlocutory decision, not yet final" : null,
      );

    default:
      if (epoSaysMaintainedAmended(epoStatusText)) {
        return make("MAINTAINED_AS_AMENDED", false, [...reasoning, `Register status: "${epoStatusText}".`], epoStatusText);
      }
      return make("UNKNOWN", false, [...reasoning, "The outcome of the Opposition Division decision is not available."], epoStatusText);
  }
}
