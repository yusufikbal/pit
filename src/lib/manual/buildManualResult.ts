/**
 * ManualCase → PatentResult (dataSource "manual").
 *
 * Manually entered data is the user's statement, not EPO data: the status is
 * always marked as not verified, every event's source is "Manual entry", and
 * calculated time limits are PIT-derived.
 */
import { addMonths, compareIso, todayIso } from "../dates";
import { normalizePatentNumber } from "../patentNumber";
import { registerUrl, documentListUrl, boardsOfAppealSearchUrl } from "../links";
import { finalizeTimeline, type Candidate } from "../services/buildResult";
import { classifyLegalStatus } from "../services/legalStatus";
import { formatAppealNumber } from "../services/recordClassifier";
import type {
  Appeal,
  AppealOutcome,
  Hearing,
  ISODate,
  Opposition,
  OppositionDecision,
  Party,
  PatentResult,
  SourceReference,
} from "../types";
import { computeDeadlines, d, latestAppealPeriodEnd } from "./deadlines";
import type { ManualCase } from "./model";

const MANUAL_SOURCE: SourceReference = { label: "Manual entry", url: null, recordId: "manual" };

const OD_TITLE: Record<string, string> = {
  rejected: "Opposition Rejected",
  "maintained-amended": "Patent Maintained as Amended",
  revoked: "Patent Revoked",
};
const OD_TYPE = {
  rejected: "PATENT_MAINTAINED_AS_GRANTED",
  "maintained-amended": "PATENT_MAINTAINED_AS_AMENDED",
  revoked: "PATENT_REVOKED",
} as const;
const BOARD_TEXT: Record<string, string> = {
  dismissed: "Appeal dismissed",
  remitted: "Case remitted to the Opposition Division",
  revoked: "Patent revoked by the Board",
  "maintained-amended": "Patent maintained as amended",
  "maintained-granted": "Patent maintained as granted",
};

function hearing(dateStr: string, held: boolean, today: ISODate): Hearing | null {
  const date = d(dateStr);
  if (!date) return null;
  const future = compareIso(date, today) > 0;
  return { date, state: future ? "scheduled" : held ? "held" : "unknown", source: MANUAL_SOURCE };
}

export function buildManualResult(c: ManualCase, now: Date = new Date()): PatentResult {
  const today = todayIso(now);
  const warnings: string[] = [];
  const missing: string[] = [];

  let display = c.publicationNumber.trim();
  let epodoc: string | null = null;
  try {
    const n = normalizePatentNumber(display);
    display = n.display;
    epodoc = n.epodoc;
  } catch {
    if (display) warnings.push("The patent number entered is not a valid EP publication number.");
  }

  const grantDate = d(c.grantDate);
  const oppositionDeadline = grantDate ? addMonths(grantDate, 9) : null;
  const proprietors: Party[] = c.proprietor
    .split(/;|\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((name) => ({ name }));

  if (!grantDate) missing.push("Grant Date");
  if (!c.title.trim()) missing.push("Title of Invention");
  if (proprietors.length === 0) missing.push("Patent Proprietor");

  const { deadlines, warnings: dlWarnings } = computeDeadlines(c, today);
  warnings.push(...dlWarnings);

  const candidates: Candidate[] = [];
  const push = (cand: Omit<Candidate, "priority" | "source"> & { source?: SourceReference | null }) =>
    candidates.push({ priority: 0, source: MANUAL_SOURCE, ...cand });

  if (grantDate) {
    push({ type: "PATENT_GRANTED", date: grantDate, dateKind: "Date of publication of the mention of grant", phase: "grant" });
  }

  // Oppositions
  const opponents = c.oppositions
    .filter((o) => o.opponent.trim() || o.filingDate.trim())
    .map((o, i) => ({
      name: o.opponent.trim() || `Opponent ${i + 1}`,
      address: null,
      country: null,
      sequence: i + 1,
      representative: o.representative.trim() ? { name: o.representative.trim() } : null,
      dateOfOpposition: d(o.filingDate),
      epoStatus: null,
    }));
  const byDate = new Map<ISODate, typeof opponents>();
  for (const o of opponents) if (o.dateOfOpposition) byDate.set(o.dateOfOpposition, [...(byDate.get(o.dateOfOpposition) ?? []), o]);
  for (const [date, list] of byDate) {
    push({
      type: "OPPOSITION_FILED",
      date,
      dateKind: "Date of filing of the notice of opposition",
      title: list.length > 1 ? `Opposition Filed (${list.length} opponents)` : "Opposition Filed",
      party: list.map((o) => o.name).join("; "),
      phase: "opposition",
    });
  }

  // OD rounds
  const odDecisions: OppositionDecision[] = [];
  const odHearings: Hearing[] = [];
  for (const r of c.odRounds) {
    const summons = d(r.summonsDispatchDate);
    if (summons) {
      push({ type: "ORAL_PROCEEDINGS_SCHEDULED", date: summons, dateKind: "Date of dispatch", title: "Summons to Oral Proceedings", phase: "opposition" });
    }
    const h = hearing(r.hearingDate, r.hearingHeld, today);
    if (h) {
      odHearings.push(h);
      push({
        type: h.state === "held" ? "ORAL_PROCEEDINGS_HELD" : "ORAL_PROCEEDINGS_SCHEDULED",
        date: h.date,
        dateKind: "Date of hearing",
        title: h.state === "scheduled" ? "Oral Proceedings Scheduled" : h.state === "held" ? "Oral Proceedings Held" : "Oral Proceedings",
        description: h.state === "unknown" ? "Not marked as held in the entered data." : null,
        phase: "opposition",
        scheduled: h.state === "scheduled",
      });
    }
    const date = d(r.decisionDate);
    if (date && r.outcome) {
      odDecisions.push({ date, outcome: r.outcome, sourceText: OD_TITLE[r.outcome], source: MANUAL_SOURCE });
      push({
        type: OD_TYPE[r.outcome],
        date,
        dateKind: "Date of the written decision",
        title: OD_TITLE[r.outcome],
        description: "Opposition Division decision (manual entry).",
        phase: "opposition",
      });
    }
  }

  // Appeals
  const activeOpponents = opponents;
  const appeals: Appeal[] = c.appeals
    .filter((a) => a.noticeDate.trim() || a.caseNumber.trim())
    .map((a) => {
      const { caseNumber, board } = formatAppealNumber(a.caseNumber.trim() || null);
      const role = a.appellantRole || null;
      const group = caseNumber;
      const notice = d(a.noticeDate);
      const grounds = d(a.groundsDate);
      const decisionDate = d(a.decisionDate);
      const withdrawn = a.outcome === "withdrawn";
      const decided = !!a.outcome && !withdrawn;
      const appellants: Party[] = a.appellantName.trim()
        ? [{ name: a.appellantName.trim() }]
        : role === "proprietor"
          ? proprietors
          : [];
      const respondents: Party[] = role === "proprietor" ? activeOpponents : role === "opponent" ? proprietors : [];

      if (notice) {
        push({
          type: "NOTICE_OF_APPEAL",
          date: notice,
          dateKind: "Date of filing of the notice of appeal",
          party: role ? `Appellant: ${role === "proprietor" ? "Proprietor" : "Opponent"}` : null,
          phase: "appeal",
          group,
        });
      }
      if (grounds) {
        push({ type: "STATEMENT_OF_GROUNDS", date: grounds, dateKind: "Date of filing of the statement of grounds", phase: "appeal", group });
      }
      const summons = d(a.summonsDispatchDate);
      if (summons) {
        push({ type: "BOARD_COMMUNICATION", date: summons, dateKind: "Date of dispatch", title: "Summons to Appeal Oral Proceedings", phase: "appeal", group });
      }
      const h = hearing(a.hearingDate, a.hearingHeld, today);
      if (h) {
        push({
          type: h.state === "scheduled" ? "APPEAL_ORAL_PROCEEDINGS_SCHEDULED" : "APPEAL_ORAL_PROCEEDINGS",
          date: h.date,
          dateKind: "Date of hearing",
          title: h.state === "scheduled" ? "Appeal Oral Proceedings Scheduled" : h.state === "held" ? "Appeal Oral Proceedings Held" : "Appeal Oral Proceedings",
          phase: "appeal",
          scheduled: h.state === "scheduled",
          group,
        });
      }
      if (decisionDate && a.outcome) {
        if (withdrawn) {
          push({ type: "APPEAL_WITHDRAWN", date: decisionDate, dateKind: "Date of withdrawal", phase: "appeal", group });
        } else {
          push({
            type: a.outcome === "remitted" ? "CASE_REMITTED" : "BOARD_DECISION",
            date: decisionDate,
            dateKind: "Date of decision",
            title: a.outcome === "remitted" ? "Case Remitted to Opposition Division" : `Board of Appeal Decision — ${BOARD_TEXT[a.outcome]}`,
            party: caseNumber,
            phase: "appeal",
            group,
          });
        }
      }
      if (a.outcome && !decisionDate) warnings.push(`Appeal ${caseNumber ?? ""}: outcome entered without a date.`.replace("  ", " "));

      return {
        caseNumber,
        rawCaseNumber: a.caseNumber.trim() || null,
        board,
        phase: "opposition",
        appellantRole: role,
        appellants,
        respondents,
        partiesDerived: !a.appellantName.trim() && !!role,
        interlocutoryRevisionDate: null,
        decisionDispatchDate: null,
        dateOfFiling: notice,
        statementOfGroundsDate: grounds,
        communications: summons ? [{ date: summons, text: "Summons to oral proceedings", source: MANUAL_SOURCE }] : [],
        preliminaryOpinionDate: null,
        oralProceedings: h ? [h] : [],
        decision: decided ? { date: decisionDate, outcome: a.outcome as AppealOutcome, sourceText: null, source: MANUAL_SOURCE } : null,
        withdrawnDate: withdrawn ? decisionDate : null,
        status: withdrawn ? "withdrawn" : decided ? "decided" : "pending",
        decisionSearchUrl: caseNumber ? boardsOfAppealSearchUrl() : null,
        sources: [MANUAL_SOURCE],
      } satisfies Appeal;
    });

  // Calculated time limits as timeline events (PIT-derived)
  for (const dl of deadlines) {
    const isPeriodEnd = dl.id === "opposition-period";
    push({
      type: isPeriodEnd ? "OPPOSITION_DEADLINE" : "OTHER",
      date: dl.dueDate,
      dateKind: dl.period ? `End of time limit (${dl.legalBasis})` : `Date set by the EPO (${dl.legalBasis})`,
      title: isPeriodEnd ? "Opposition Deadline" : `Deadline: ${dl.label}`,
      description: [
        `${dl.legalBasis}${dl.period ? ` — ${dl.period} from ${dl.trigger.label.toLowerCase()}` : ""}.`,
        dl.startBasis,
        dl.extended ? `Extended from ${dl.rawDate} (weekend, Rule 134(1) EPC).` : null,
        dl.metBy ? `${dl.metBy.label}: ${dl.metBy.date}${dl.state === "late" ? " — after the time limit" : ""}.` : null,
        dl.note,
      ]
        .filter(Boolean)
        .join("\n"),
      phase: dl.phase,
      scheduled: compareIso(dl.dueDate, today) > 0,
      provenance: "pit-derived",
      source: { label: "PIT calculation", url: null, recordId: `deadline:${dl.id}` },
      group: dl.group,
      normText: dl.id,
    });
  }

  // Status
  const oppositionFiled = opponents.length > 0 || odDecisions.length > 0 || appeals.length > 0;
  if (appeals.length > 0 && odDecisions.length === 0) {
    odDecisions.push({ date: null, outcome: "unknown", sourceText: "No Opposition Division decision entered.", source: MANUAL_SOURCE });
  }
  const status = classifyLegalStatus({
    today,
    grantDate,
    oppositionDeadline,
    oppositionFiled: grantDate ? oppositionFiled : null,
    noOppositionEvidence: false,
    odDecisions,
    appeals,
    epoStatusText: null,
    mode: "manual",
    appealPeriodEnd: latestAppealPeriodEnd(deadlines, c),
  });
  status.verified = false;
  status.reasoning = ["Based on manually entered data — not verified against the European Patent Register.", ...status.reasoning];
  if (status.code === "NO_OPPOSITION_FILED") status.detail = "No opposition entered";

  const timeline = finalizeTimeline(candidates, status).map((e) => {
    // Calculated deadlines are supporting detail: key only while upcoming or not met.
    if (e.source?.recordId?.startsWith("deadline:") && e.type === "OTHER") {
      const dl = deadlines.find((x) => `deadline:${x.id}` === e.source!.recordId);
      return { ...e, key: !!dl && (dl.state === "upcoming" || dl.state === "due-soon" || dl.state === "late") };
    }
    return e;
  });

  const opposition: Opposition | null = oppositionFiled
    ? {
        opponents,
        grounds: [],
        proprietorResponseDate: null,
        preliminaryOpinionDate: null,
        oralProceedings: odHearings,
        decisions: odDecisions,
        status: status.code,
        sources: [MANUAL_SOURCE],
      }
    : null;

  return {
    query: c.publicationNumber,
    normalizedNumber: display || "Manual entry",
    patent: {
      publicationNumber: display || "Manual entry",
      applicationNumber: null,
      title: c.title.trim() || null,
      proprietors,
      filingDate: null,
      priorityDate: null,
      grantDate,
      oppositionDeadline,
      registerUrl: epodoc ? registerUrl(null, epodoc) : "",
      documentListUrl: epodoc ? documentListUrl(null) : null,
    },
    status,
    oppositions: opposition,
    oppositionDataAvailable: true,
    appeals,
    appealDataAvailable: true,
    timeline,
    dataQuality: { missing, warnings, constituents: [] },
    retrievedAt: now.toISOString(),
    dataSource: "manual",
    deadlines,
  };
}
