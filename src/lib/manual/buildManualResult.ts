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
  // Key Events: one summary node at the first opposition. All Events: every opposition individually.
  const firstOpp = [...byDate.keys()].sort()[0];
  if (firstOpp) {
    const withDate = opponents.filter((o) => o.dateOfOpposition);
    const many = withDate.length > 1;
    push({
      type: "OPPOSITION_FILED",
      date: firstOpp,
      dateKind: many ? "Date of filing of the first notice of opposition" : "Date of filing of the notice of opposition",
      title: many ? `Oppositions Filed (${withDate.length})` : "Opposition Filed",
      party: many ? `First: ${byDate.get(firstOpp)![0].name}` : withDate[0].name,
      description: withDate.map((o) => `${o.dateOfOpposition!.split("-").reverse().join(".")} — ${o.name}`).join("\n"),
      phase: "opposition",
      inAll: !many,
    });
    if (many) {
      withDate.forEach((o, i) => {
        push({
          type: "OPPOSITION_FILED",
          date: o.dateOfOpposition!,
          dateKind: "Date of filing of the notice of opposition",
          title: `Opposition ${o.sequence ?? i + 1} Filed`,
          party: o.name,
          description: o.representative ? `Representative: ${o.representative.name}` : null,
          phase: "opposition",
          key: false,
          normText: `opponent-${o.sequence ?? i}`,
        });
      });
    }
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

  // Appeals — entries with the same case number are one appeal case (several
  // parties may appeal the same decision); the case outcome applies to all.
  const activeOpponents = opponents;
  const entries = c.appeals.filter((a) => a.noticeDate.trim() || a.caseNumber.trim());
  const groups = new Map<string, typeof entries>();
  entries.forEach((a, i) => {
    const k = a.caseNumber.replace(/\s/g, "").toUpperCase().split("-")[0] || `__${i}`;
    groups.set(k, [...(groups.get(k) ?? []), a]);
  });
  const fmtList = (ds: ISODate[]) => ds.map((x) => x.split("-").reverse().join(".")).join(", ");
  const appeals: Appeal[] = [...groups.values()].map((group) => {
    const lead = group.find((a) => a.outcome) ?? group[0];
    const { caseNumber, board } = formatAppealNumber(lead.caseNumber.trim() || null);
    const roles = new Set(group.map((a) => a.appellantRole).filter(Boolean));
    const role = roles.size === 1 ? ([...roles][0] as "proprietor" | "opponent") : null;
    const gid = caseNumber;
    const filings = group.map((a) => ({ noticeDate: d(a.noticeDate), feeDate: null, groundsDate: d(a.groundsDate) }));
    const notices = filings.map((f) => f.noticeDate).filter((x): x is ISODate => !!x).sort();
    const grounds = filings.map((f) => f.groundsDate).filter((x): x is ISODate => !!x).sort();
    const decisionDate = d(lead.decisionDate);
    const withdrawn = lead.outcome === "withdrawn";
    const decided = !!lead.outcome && !withdrawn;
    const names = group.map((a) => a.appellantName.trim()).filter(Boolean);
    const appellants: Party[] = names.length ? names.map((name) => ({ name })) : role === "proprietor" ? proprietors : [];
    const respondents: Party[] = role === "proprietor" ? activeOpponents : role === "opponent" ? proprietors : [];
    const n = filings.length;

    // Key Events: summary nodes for the first notice / first statement. All Events: each individually.
    if (notices.length) {
      push({
        type: "NOTICE_OF_APPEAL",
        date: notices[0],
        dateKind: n > 1 ? "Date of filing of the first notice of appeal" : "Date of filing of the notice of appeal",
        title: n > 1 ? `Appeals Filed (${n})` : "Notice of Appeal Filed",
        party: n > 1 ? `${n} appeals` : role ? `Appellant: ${role === "proprietor" ? "Proprietor" : "Opponent"}` : null,
        description: n > 1 ? `Notices filed: ${fmtList(notices)}` : null,
        phase: "appeal",
        group: gid,
        inAll: n === 1,
      });
    }
    if (grounds.length) {
      push({
        type: "STATEMENT_OF_GROUNDS",
        date: grounds[0],
        dateKind: grounds.length > 1 ? "Date of filing of the first statement of grounds" : "Date of filing of the statement of grounds",
        title: "Statement of Grounds Filed",
        party: grounds.length > 1 ? `First of ${grounds.length}` : null,
        description: grounds.length > 1 ? `Statements filed: ${fmtList(grounds)}` : null,
        phase: "appeal",
        group: gid,
        inAll: grounds.length === 1,
      });
    }
    const sortedFilings = [...filings].sort((x, y) => (x.noticeDate ?? "").localeCompare(y.noticeDate ?? ""));
    if (n > 1) {
      sortedFilings.forEach((f, idx) => {
        if (f.noticeDate) {
          push({
            type: "NOTICE_OF_APPEAL",
            date: f.noticeDate,
            dateKind: "Date of filing of the notice of appeal",
            title: `Appeal ${idx + 1} of ${n} Filed`,
            party: caseNumber,
            phase: "appeal",
            group: gid,
            key: false,
            normText: `appeal-${idx}`,
          });
        }
      });
    }
    if (grounds.length > 1) {
      sortedFilings.forEach((f, idx) => {
        if (f.groundsDate) {
          push({
            type: "STATEMENT_OF_GROUNDS",
            date: f.groundsDate,
            dateKind: "Date of filing of the statement of grounds",
            title: `Grounds of Appeal ${idx + 1} Filed`,
            party: caseNumber,
            phase: "appeal",
            group: gid,
            key: false,
            normText: `grounds-${idx}`,
          });
        }
      });
    }
    const summons = group.map((a) => d(a.summonsDispatchDate)).find(Boolean) ?? null;
    if (summons) {
      push({ type: "BOARD_COMMUNICATION", date: summons, dateKind: "Date of dispatch", title: "Summons to Appeal Oral Proceedings", phase: "appeal", group: gid });
    }
    const hEntry = group.find((a) => a.hearingDate.trim());
    const h = hEntry ? hearing(hEntry.hearingDate, hEntry.hearingHeld, today) : null;
    if (h) {
      push({
        type: h.state === "scheduled" ? "APPEAL_ORAL_PROCEEDINGS_SCHEDULED" : "APPEAL_ORAL_PROCEEDINGS",
        date: h.date,
        dateKind: "Date of hearing",
        title: h.state === "scheduled" ? "Appeal Oral Proceedings Scheduled" : h.state === "held" ? "Appeal Oral Proceedings Held" : "Appeal Oral Proceedings",
        phase: "appeal",
        scheduled: h.state === "scheduled",
        group: gid,
      });
    }
    if (decisionDate && lead.outcome) {
      if (withdrawn) {
        push({ type: "APPEAL_WITHDRAWN", date: decisionDate, dateKind: "Date of withdrawal", phase: "appeal", group: gid });
      } else {
        push({
          type: lead.outcome === "remitted" ? "CASE_REMITTED" : "BOARD_DECISION",
          date: decisionDate,
          dateKind: "Date of decision",
          title: lead.outcome === "remitted" ? "Case Remitted to Opposition Division" : `Board of Appeal Decision — ${BOARD_TEXT[lead.outcome]}`,
          party: caseNumber,
          phase: "appeal",
          group: gid,
        });
      }
    }
    if (lead.outcome && !decisionDate) warnings.push(`Appeal ${caseNumber ?? ""}: outcome entered without a date.`.replace("  ", " "));
    const petition = group.map((a) => d(a.petitionDate ?? "")).find(Boolean) ?? null;
    if (petition) {
      push({
        type: "OTHER",
        title: "Petition for Review Filed",
        date: petition,
        dateKind: "Date of filing of the petition for review",
        description: "Petition for review (Art. 112a EPC). No suspensive effect (Art. 112a(3) EPC).",
        phase: "appeal",
        group: gid,
        key: true,
        normText: `petition ${gid ?? ""}`,
      });
    }

    return {
      caseNumber,
      rawCaseNumber: lead.caseNumber.trim() || null,
      board,
      phase: "opposition",
      appellantRole: role,
      appellants,
      respondents,
      partiesDerived: names.length === 0 && !!role,
      interlocutoryRevisionDate: null,
      decisionDispatchDate: d(lead.dispatchDate ?? ""),
      filings,
      dateOfFiling: notices[0] ?? null,
      statementOfGroundsDate: grounds[0] ?? null,
      communications: summons ? [{ date: summons, text: "Summons to oral proceedings", source: MANUAL_SOURCE }] : [],
      preliminaryOpinionDate: null,
      oralProceedings: h ? [h] : [],
      decision: decided ? { date: decisionDate, outcome: lead.outcome as AppealOutcome, sourceText: null, source: MANUAL_SOURCE } : null,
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
    petitions: [],
    timeline,
    dataQuality: { missing, warnings, constituents: [] },
    retrievedAt: now.toISOString(),
    dataSource: "manual",
    deadlines,
  };
}
