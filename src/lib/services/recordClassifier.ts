/**
 * Classifies individual Register records (procedural steps, dossier events)
 * into PIT timeline event types.
 *
 * The OPS documentation does not publish an authoritative list of opposition /
 * appeal procedural-step and event codes (the list lives in the Register's
 * "all events" page and the PATSTAT EP Register catalogue). PIT therefore
 * classifies by the structural phase attribute (procedure-step-phase) and by
 * the official description text, conservatively. Unrecognised records in
 * opposition/appeal phases are still shown in "All Events" as "OTHER".
 *
 * Date kinds are kept explicit: e.g. a summons is dated by its dispatch date,
 * never presented as the date of the hearing.
 */
import type { TimelineEventType, TimelinePhase } from "../types";

export interface RecordInput {
  text: string;
  /** procedure-step-phase for steps; null for events. */
  phase: string | null;
  /** step-date-type for steps; null for events. */
  dateType: string | null;
}

export interface RecordClassification {
  type: TimelineEventType;
  phase: TimelinePhase;
  /** True if the date is the date of a hearing (not a dispatch date). */
  isHearingDate: boolean;
  outcome?: "rejected" | "maintained-amended" | "revoked";
}

export function phaseFromStepPhase(phase: string | null, text: string): TimelinePhase | null {
  const p = (phase ?? "").toLowerCase();
  if (p.startsWith("appeal") || p.startsWith("petition")) return "appeal";
  if (p.startsWith("opposition")) return "opposition";
  if (p && p !== "undefined") return null; // examination, search, fees, ... → not relevant
  const t = text.toLowerCase();
  if (/\b(appeal|board of appeal|boards of appeal|petition for review)\b/.test(t)) return "appeal";
  if (/\boppos/.test(t)) return "opposition";
  return null;
}

const has = (t: string, re: RegExp) => re.test(t);

export function classifyRecord(input: RecordInput): RecordClassification | null {
  const raw = input.text.replace(/^(new entry|change)\s*:\s*/i, "");
  const t = raw.toLowerCase();
  const dateType = (input.dateType ?? "").toUpperCase();

  // Grant (Bulletin mention). Exclude intention-to-grant and fee records.
  if (has(t, /\(expected\) grant|mention of (the )?grant|^grant of (the )?patent$/) && !has(t, /intention|fee/)) {
    return { type: "PATENT_GRANTED", phase: "grant", isHearingDate: false };
  }

  if (has(t, /no opposition filed/)) {
    return { type: "NO_OPPOSITION_FILED", phase: "opposition", isHearingDate: false };
  }

  const phase = phaseFromStepPhase(input.phase, raw);
  if (!phase) return null;

  // Oral proceedings
  if (has(t, /oral proceedings/)) {
    // Live OPS data has no dedicated date type for hearings: the step is described as
    // "Date of oral proceedings" and carries e.g. DATE_OF_REQUEST. A dispatch date is
    // never taken as the hearing date (that is the summons).
    const hearing =
      /ORAL|HEARING|PROCEEDINGS/.test(dateType) ||
      (has(t, /^date of oral proceedings/) && dateType !== "DATE_OF_DISPATCH");
    if (has(t, /minutes/)) {
      return { type: phase === "appeal" ? "APPEAL_ORAL_PROCEEDINGS" : "ORAL_PROCEEDINGS_HELD", phase, isHearingDate: false };
    }
    if (has(t, /cancel/)) return { type: "OTHER", phase, isHearingDate: false };
    if (hearing) {
      return {
        type: phase === "appeal" ? "APPEAL_ORAL_PROCEEDINGS_SCHEDULED" : "ORAL_PROCEEDINGS_SCHEDULED",
        phase,
        isHearingDate: true,
      };
    }
    // summons or other dispatch → dated by dispatch, not by hearing
    return {
      type: phase === "appeal" ? "APPEAL_ORAL_PROCEEDINGS_SCHEDULED" : "ORAL_PROCEEDINGS_SCHEDULED",
      phase,
      isHearingDate: false,
    };
  }

  if (has(t, /preliminary (opinion|and non-binding)|annex to (the )?(communication|summons)|rule 116|article 15\(1\)/)) {
    return { type: "PRELIMINARY_OPINION", phase, isHearingDate: false };
  }

  if (phase === "appeal") {
    // Petitions for review (Art. 112a) are handled separately; never a Board decision.
    if (has(t, /petition for review/)) return { type: "OTHER", phase, isHearingDate: false };
    if (has(t, /remit/)) return { type: "CASE_REMITTED", phase, isHearingDate: false };
    if (has(t, /withdraw/) && has(t, /appeal/)) return { type: "APPEAL_WITHDRAWN", phase, isHearingDate: false };
    if (has(t, /statement of grounds|grounds of appeal/)) return { type: "STATEMENT_OF_GROUNDS", phase, isHearingDate: false };
    if (has(t, /notice of appeal|appeal (filed|lodged)|filing of (the )?appeal/)) {
      return { type: "NOTICE_OF_APPEAL", phase, isHearingDate: false };
    }
    if (has(t, /decision/)) return { type: "BOARD_DECISION", phase, isHearingDate: false };
    if (has(t, /communication/)) return { type: "BOARD_COMMUNICATION", phase, isHearingDate: false };
    return { type: "OTHER", phase, isHearingDate: false };
  }

  // Opposition phase
  if (has(t, /withdraw/) && has(t, /oppos/)) return { type: "OPPOSITION_WITHDRAWN", phase, isHearingDate: false };
  // Consequences of a revocation already decided elsewhere (e.g. by a Board) — not a new decision.
  if (has(t, /legal effect of revocation|communication that the patent (will be|is) revoked/)) {
    return { type: "OTHER", phase, isHearingDate: false };
  }
  // "Interlocutory decision in opposition" = maintenance in amended form (Art. 101(3)(a), 106(2) EPC).
  if (has(t, /interlocutory decision/)) {
    return { type: "PATENT_MAINTAINED_AS_AMENDED", phase, isHearingDate: false, outcome: "maintained-amended" };
  }
  if (has(t, /invitation to (the )?proprietor|request to file observations/)) return { type: "OTHER", phase, isHearingDate: false };
  if (has(t, /revo(k|cation)/) && !has(t, /request for revocation/)) {
    return { type: "PATENT_REVOKED", phase, isHearingDate: false, outcome: "revoked" };
  }
  if (has(t, /amended form|maintain(ed)?.{0,30}amended|maintenance.{0,30}amended/)) {
    return { type: "PATENT_MAINTAINED_AS_AMENDED", phase, isHearingDate: false, outcome: "maintained-amended" };
  }
  if (has(t, /rejection of (the )?opposition|opposition(s)? (was |were )?rejected/)) {
    return { type: "PATENT_MAINTAINED_AS_GRANTED", phase, isHearingDate: false, outcome: "rejected" };
  }
  if (has(t, /decision/)) return { type: "OPPOSITION_DIVISION_DECISION", phase, isHearingDate: false };
  if (has(t, /reply|observations|response/) && has(t, /proprietor|notice of opposition|rule 79/)) {
    return { type: "PROPRIETOR_RESPONSE", phase, isHearingDate: false };
  }
  if (has(t, /notice of opposition|opposition filed|filing of (the )?opposition|^opposition$/)) {
    return { type: "OPPOSITION_FILED", phase, isHearingDate: false };
  }
  return { type: "OTHER", phase, isHearingDate: false };
}

export type AppealOutcomeText = "dismissed" | "remitted" | "revoked" | "maintained-amended" | "maintained-granted" | "set-aside" | "withdrawn" | "unknown";

/** Interprets ep-appeal-result text, e.g. "APPEAL OF PROPRIETOR REJECTED". Unknown text → "unknown". */
export function classifyAppealResult(text: string | null): AppealOutcomeText {
  if (!text) return "unknown";
  const t = text.toUpperCase();
  if (/WITHDRAW/.test(t)) return "withdrawn";
  if (/REMIT/.test(t)) return "remitted";
  if (/REJECTED|DISMISSED|INADMISSIBLE/.test(t)) return "dismissed";
  if (/REVOK|REVOC/.test(t)) return "revoked";
  if (/AMENDED/.test(t)) return "maintained-amended";
  if (/MAINTAIN/.test(t)) return "maintained-granted";
  if (/SET ASIDE/.test(t)) return "set-aside";
  return "unknown";
}

/** Appellant role named in the result text ("APPEAL OF PROPRIETOR …"). */
export function appellantRoleFromResult(text: string | null): "proprietor" | "opponent" | "applicant" | null {
  if (!text) return null;
  const t = text.toUpperCase();
  if (/OF (THE )?PROPRIETOR/.test(t)) return "proprietor";
  if (/OF (THE )?OPPONENT/.test(t)) return "opponent";
  if (/OF (THE )?APPLICANT/.test(t)) return "applicant";
  return null;
}

/** "T0844/18-3308" → { caseNumber: "T 844/18", board: "3.3.08" } */
export function formatAppealNumber(raw: string | null): { caseNumber: string | null; board: string | null } {
  if (!raw) return { caseNumber: null, board: null };
  const m = /^([TJGRW])\s*0*(\d+)\/(\d{2})(?:-(\d)(\d)(\d{2}))?/i.exec(raw.trim());
  if (!m) return { caseNumber: raw, board: null };
  return {
    caseNumber: `${m[1].toUpperCase()} ${m[2]}/${m[3]}`,
    board: m[4] ? `${m[4]}.${m[5]}.${m[6]}` : null,
  };
}
