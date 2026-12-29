/**
 * RawRegister → PatentResult.
 *
 * Builds the patent overview, opposition and appeal proceedings, the legal
 * status classification and the de-duplicated timeline. Structured biblio
 * data (opposition-data, ep-appeal-data, date-of-revocation, …) takes priority
 * over text-classified procedural steps and dossier events.
 */
import { addMonths, compareIso, todayIso } from "../dates";
import type { RawProceduralStep, RawRegister } from "../epo/registerModel";
import { boardsOfAppealSearchUrl, documentListUrl, registerUrl } from "../links";
import type { NormalizedPatentNumber } from "../patentNumber";
import type {
  Appeal,
  DataQuality,
  Hearing,
  ISODate,
  LegalStatus,
  PetitionForReview,
  Opponent,
  Opposition,
  OppositionDecision,
  Party,
  Patent,
  PatentPublication,
  PatentResult,
  Provenance,
  SourceReference,
  TimelineEvent,
  TimelineEventType,
  TimelinePhase,
  TimelineTone,
} from "../types";
import { classifyLegalStatus } from "./legalStatus";
import {
  appellantRoleFromResult,
  classifyAppealResult,
  classifyRecord,
  formatAppealNumber,
  phaseFromStepPhase,
} from "./recordClassifier";

export const EVENT_TITLES: Record<TimelineEventType, string> = {
  PATENT_GRANTED: "Patent Granted",
  OPPOSITION_FILED: "Opposition Filed",
  OPPOSITION_DEADLINE: "Opposition Deadline",
  NO_OPPOSITION_FILED: "No Opposition Filed",
  PROPRIETOR_RESPONSE: "Proprietor's Response",
  PRELIMINARY_OPINION: "Preliminary Opinion Issued",
  ORAL_PROCEEDINGS_SCHEDULED: "Oral Proceedings Scheduled",
  ORAL_PROCEEDINGS_HELD: "Oral Proceedings Held",
  OPPOSITION_DIVISION_DECISION: "Opposition Division Decision",
  PATENT_MAINTAINED_AS_GRANTED: "Patent Maintained as Granted",
  PATENT_MAINTAINED_AS_AMENDED: "Patent Maintained as Amended",
  PATENT_REVOKED: "Patent Revoked",
  OPPOSITION_WITHDRAWN: "Opposition Withdrawn",
  NOTICE_OF_APPEAL: "Notice of Appeal Filed",
  STATEMENT_OF_GROUNDS: "Statement of Grounds of Appeal Filed",
  BOARD_COMMUNICATION: "Board of Appeal Communication",
  APPEAL_ORAL_PROCEEDINGS: "Appeal Oral Proceedings",
  APPEAL_ORAL_PROCEEDINGS_SCHEDULED: "Appeal Oral Proceedings Scheduled",
  BOARD_DECISION: "Board of Appeal Decision",
  APPEAL_WITHDRAWN: "Appeal Withdrawn",
  CASE_REMITTED: "Case Remitted to Opposition Division",
  FINAL_DECISION: "Final Decision",
  OTHER: "Procedural Step",
};

export const BOARD_TITLE: Record<string, string> = {
  dismissed: "Board Decision: Appeal Dismissed",
  revoked: "Board Decision: Patent Revoked",
  "maintained-amended": "Board Decision: Maintained as Amended",
  "maintained-granted": "Board Decision: Maintained as Granted",
  "set-aside": "Board Decision: Decision Set Aside",
};

const NON_KEY: Set<TimelineEventType> = new Set(["OPPOSITION_WITHDRAWN", "OTHER"]);
/** Facts that occur once; different sources may carry different dates for them. */
const SINGLETON: Set<TimelineEventType> = new Set(["PATENT_GRANTED", "NO_OPPOSITION_FILED", "OPPOSITION_DEADLINE"]);

export interface Candidate {
  type: TimelineEventType;
  date: ISODate;
  dateKind: string;
  title?: string;
  description?: string | null;
  party?: string | null;
  phase: TimelinePhase;
  scheduled?: boolean;
  provenance?: Provenance;
  source: SourceReference | null;
  group?: string | null;
  /** lower = preferred when de-duplicating */
  priority: number;
  /** Overrides the default Key/All classification. */
  key?: boolean;
  /** false = summary node shown in Key Events only (All Events lists the individual items). */
  inAll?: boolean;
  normText?: string;
}

const DATE_PREFERENCE = ["DATE_OF_DECISION", "RESULT_DATE", "DATE_OF_DISPATCH", "DATE_OF_REQUEST", "DATE_OF_REPLY", "DATE_EFFECTIVE", "DATE_OF_PAYMENT"];

function humanDateType(t: string | null): string {
  if (!t) return "Date";
  const map: Record<string, string> = {
    DATE_OF_DECISION: "Date of decision",
    DATE_OF_DISPATCH: "Date of dispatch",
    DATE_OF_REQUEST: "Date of request",
    DATE_OF_REPLY: "Date of reply",
    DATE_OF_PAYMENT: "Date of payment",
    RESULT_DATE: "Date of result",
    DATE_EFFECTIVE: "Date effective",
  };
  return map[t] ?? t.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

function primaryStepDate(step: RawProceduralStep, preferHearing: boolean, preferReply: boolean) {
  if (step.dates.length === 0) return null;
  if (preferHearing) {
    const h = step.dates.find((d) => /ORAL|HEARING|PROCEEDINGS/i.test(d.type ?? ""));
    if (h) return h;
    // "Date of oral proceedings" steps (live OPS) carry the hearing date under a generic type.
    if (/^date of oral proceedings/i.test(stepDescription(step))) {
      const nonDispatch = step.dates.filter((d) => d.type !== "DATE_OF_DISPATCH");
      if (nonDispatch.length === 1) return nonDispatch[0];
    }
  }
  if (preferReply) {
    const r = step.dates.find((d) => d.type === "DATE_OF_REPLY");
    if (r) return r;
  }
  for (const pref of DATE_PREFERENCE) {
    const d = step.dates.find((x) => x.type === pref);
    if (d) return d;
  }
  return step.dates[0];
}

function stepDescription(step: RawProceduralStep): string {
  return (
    step.texts.find((t) => t.type === "STEP_DESCRIPTION" || t.type === "STEP_DESCRIPTION_NAME")?.text ??
    step.texts[0]?.text ??
    step.code ??
    "Procedural step"
  );
}

export interface BuildOptions {
  query: string;
  now?: Date;
  dataSource: PatentResult["dataSource"];
  constituents: DataQuality["constituents"];
}

export function buildPatentResult(raw: RawRegister, num: NormalizedPatentNumber, opts: BuildOptions): PatentResult {
  const now = opts.now ?? new Date();
  const today = todayIso(now);
  const missing: string[] = [];
  const warnings: string[] = [];

  // ── Patent overview ────────────────────────────────────────────────────
  const appNo = raw.applicationRef?.docNumber
    ? `EP${raw.applicationRef.docNumber.replace(/^EP/i, "")}`
    : null;
  const bPub = raw.publications
    .filter((p) => p.country === "EP" && p.kind?.startsWith("B"))
    .sort((a, b) => compareIso(a.date, b.date))[0];
  const publicationNumber = bPub
    ? `EP${(bPub.docNumber ?? num.number).padStart(7, "0")}${bPub.kind ?? ""}`
    : num.display;
  const title =
    raw.titles.find((t) => t.lang === "en")?.text ??
    raw.titles.find((t) => t.lang === "fr")?.text ??
    raw.titles[0]?.text ??
    null;
  const priorityDate =
    raw.priorities
      .map((p) => p.date)
      .filter((d): d is string => !!d)
      .sort()[0] ?? null;
  const grantDate = raw.grantDate;
  const oppositionDeadline = grantDate ? addMonths(grantDate, 9) : null;
  const regUrl = registerUrl(appNo, num.epodoc);
  const docListUrl = documentListUrl(appNo);

  const publications: PatentPublication[] = raw.publications
    .filter((p) => p.country === "EP" && p.kind && /^[AB]\d$/.test(p.kind))
    .map((p) => ({
      number: `EP${(p.docNumber ?? num.number).replace(/^EP/i, "").padStart(7, "0")}${p.kind}`,
      kind: p.kind as string,
      date: p.date,
      bulletin: p.gazette ?? null,
    }))
    .filter((p, i, all) => all.findIndex((q) => q.number === p.number) === i)
    .sort((a, b) => compareIso(a.date, b.date) || a.kind.localeCompare(b.kind));

  const patent: Patent = {
    publicationNumber,
    applicationNumber: appNo,
    title,
    proprietors: raw.applicants,
    filingDate: raw.applicationRef?.date ?? null,
    priorityDate,
    grantDate,
    oppositionDeadline,
    registerUrl: regUrl,
    documentListUrl: docListUrl,
    publications,
    // Asked for but not paid for is no validation: only steps with a payment date count.
    validationStates: raw.proceduralSteps
      .filter((s) => s.code === "VAPT" && s.dates.some((d) => d.type === "DATE_OF_PAYMENT"))
      .flatMap((s) => s.texts.filter((t) => /validation states/i.test(t.type ?? "")).flatMap((t) => t.text.match(/\b[A-Z]{2}\b/g) ?? [])),
  };

  if (!appNo) missing.push("Application Number");
  if (!title) missing.push("Title of Invention");
  if (raw.applicants.length === 0) missing.push("Patent Proprietor");
  if (!patent.filingDate) missing.push("Filing Date");
  if (!priorityDate) missing.push("Priority Date");
  const preGrantStatus = !grantDate && raw.statuses.some((st) => /refused|withdrawn|examination|intended|published/i.test(st.text));
  if (!grantDate && !preGrantStatus) missing.push("Grant Date");

  const biblioSrc = (label: string, code?: string): SourceReference => ({
    label: `European Patent Register: ${label}`,
    url: regUrl,
    recordId: `biblio:${label}`,
    code: code ?? null,
  });
  const docSrc = (label: string, recordId: string | null, code: string | null): SourceReference => ({
    label: `European Patent Register: ${label}`,
    url: docListUrl ?? regUrl,
    recordId,
    code,
  });

  const candidates: Candidate[] = [];

  // Pre-grant files: show the application's own milestones (only when no patent has been granted).
  if (!grantDate) {
    if (raw.applicationRef?.date) {
      candidates.push({
        type: "OTHER",
        title: "Application Filed",
        date: raw.applicationRef.date,
        dateKind: "Date of filing",
        phase: "other",
        source: biblioSrc("application reference"),
        priority: 0,
        key: true,
        normText: "application filed",
      });
    }
    const aPub = raw.publications
      .filter((pb) => pb.country === "EP" && pb.kind?.startsWith("A") && pb.date)
      .sort((x, y) => compareIso(x.date, y.date))[0];
    if (aPub?.date) {
      candidates.push({
        type: "OTHER",
        title: "Application Published",
        date: aPub.date,
        dateKind: `Date of publication (${aPub.kind})`,
        phase: "other",
        source: biblioSrc(`publication reference (${aPub.kind})`),
        priority: 0,
        key: true,
        normText: "application published",
      });
    }
    const latest = raw.statuses.find((st) => st.date);
    if (latest?.date) {
      candidates.push({
        type: "OTHER",
        title: latest.text.replace(/^The /, "").replace(/^\w/, (c) => c.toUpperCase()),
        date: latest.date,
        dateKind: "Date of Register status change",
        description: `Register status: "${latest.text}"`,
        phase: "other",
        source: biblioSrc(`status "${latest.text}"`, latest.code ?? undefined),
        priority: 0,
        key: true,
        normText: `status ${latest.text}`,
      });
    }
  }

  // ── Structured biblio facts ────────────────────────────────────────────
  if (grantDate) {
    candidates.push({
      type: "PATENT_GRANTED",
      date: grantDate,
      dateKind: "Date of publication of the mention of grant (B1)",
      phase: "grant",
      description: `${publicationNumber} published.`,
      source: biblioSrc("publication reference (B1)"),
      priority: 0,
    });
  }
  // New specifications after grant: B2 (maintained as amended, Art. 103 EPC), B3 (limited, Art. 105c EPC).
  for (const pb of publications) {
    if ((pb.kind !== "B2" && pb.kind !== "B3") || !pb.date) continue;
    const b2 = pb.kind === "B2";
    candidates.push({
      type: "OTHER",
      title: b2 ? "Amended Specification Published (B2)" : "Limited Specification Published (B3)",
      date: pb.date,
      dateKind: `Date of publication (${pb.kind})`,
      phase: b2 ? "opposition" : "other",
      description: `${pb.number} published${pb.bulletin ? ` in European Patent Bulletin ${pb.bulletin}` : ""}. ${
        b2 ? "New specification with the claims as maintained in amended form." : "New specification with the claims as limited."
      }`,
      source: biblioSrc(`publication reference (${pb.kind})`),
      priority: 0,
      key: true,
      normText: `publication ${pb.kind}`,
    });
  }

  if (oppositionDeadline) {
    candidates.push({
      type: "OPPOSITION_DEADLINE",
      date: oppositionDeadline,
      dateKind: "End of opposition period (calculated)",
      phase: "opposition",
      scheduled: compareIso(oppositionDeadline, today) > 0,
      provenance: "pit-derived",
      description:
        "Calculated by PIT: 9 months from the mention of grant (Art. 99(1) EPC). Subject to extension under Rule 134 EPC.",
      source: biblioSrc("publication reference (B1), PIT calculation"),
      priority: 0,
    });
  }

  const noOppStatus = raw.statuses.find((s) => /no opposition filed/i.test(s.text));
  const noOppEvent = raw.events.find((e) => /no opposition filed/i.test(e.text ?? ""));
  const noOppositionEvidence = raw.oppositionNotFiledPresent || !!noOppStatus || !!noOppEvent;
  if (raw.oppositionNotFiledDate) {
    candidates.push({
      type: "NO_OPPOSITION_FILED",
      date: raw.oppositionNotFiledDate,
      dateKind: "Date recorded in Register (opposition not filed)",
      phase: "opposition",
      source: biblioSrc("opposition data (opposition-not-filed)"),
      priority: 0,
    });
  } else if (noOppEvent?.date) {
    candidates.push({
      type: "NO_OPPOSITION_FILED",
      date: noOppEvent.date,
      dateKind: noOppEvent.gazetteNumber ? `Date of event (Bulletin ${noOppEvent.gazetteNumber})` : "Date of event",
      phase: "opposition",
      source: docSrc(`event ${noOppEvent.code ?? ""}`.trim(), noOppEvent.id, noOppEvent.code),
      priority: 1,
    });
  } else if (noOppStatus?.date) {
    candidates.push({
      type: "NO_OPPOSITION_FILED",
      date: noOppStatus.date,
      dateKind: "Date of Register status change",
      phase: "opposition",
      source: biblioSrc(`status "${noOppStatus.text}"`, noOppStatus.code ?? undefined),
      priority: 2,
    });
  }

  // Opponents
  const opponents: Opponent[] = raw.opponents.map((o) => ({
    name: o.name,
    address: o.address,
    country: o.country,
    sequence: o.sequence,
    representative: o.representative,
    dateOfOpposition: o.filingDate,
    epoStatus: o.status,
  }));
  const byFilingDate = new Map<string, Opponent[]>();
  for (const o of opponents) {
    if (!o.dateOfOpposition) continue;
    byFilingDate.set(o.dateOfOpposition, [...(byFilingDate.get(o.dateOfOpposition) ?? []), o]);
  }
  // Key Events: one summary node at the first opposition. All Events: every opposition individually.
  const filingDates = [...byFilingDate.keys()].sort();
  if (filingDates.length > 0) {
    const first = filingDates[0];
    const all = opponents.filter((o) => o.dateOfOpposition);
    const many = all.length > 1;
    candidates.push({
      type: "OPPOSITION_FILED",
      date: first,
      dateKind: many ? "Date of filing of the first notice of opposition" : "Date of filing of the notice of opposition",
      title: many ? `Oppositions Filed (${all.length})` : "Opposition Filed",
      party: many ? `First: ${byFilingDate.get(first)![0].name}` : all[0].name,
      description: all.map((o) => `${o.dateOfOpposition!.split("-").reverse().join(".")}  ${o.name}`).join("\n"),
      phase: "opposition",
      source: biblioSrc("opposition data (date-opposition-filed)"),
      priority: 0,
      inAll: !many,
    });
    if (many) {
      all.forEach((o, i) => {
        candidates.push({
          type: "OPPOSITION_FILED",
          date: o.dateOfOpposition!,
          dateKind: "Date of filing of the notice of opposition",
          title: `Opposition ${o.sequence ?? i + 1} Filed`,
          party: o.name,
          description: o.representative ? `Representative: ${o.representative.name}` : null,
          phase: "opposition",
          source: biblioSrc("opposition data (date-opposition-filed)"),
          priority: 0,
          key: false,
          normText: `opponent-${o.sequence ?? i}`,
        });
      });
    }
  }
  // Opponent withdrawals (opponent-status WITHDRAWN with its status date).
  for (const ro of raw.opponents) {
    if (ro.status?.toUpperCase() === "WITHDRAWN" && ro.statusDate) {
      candidates.push({
        type: "OPPOSITION_WITHDRAWN",
        date: ro.statusDate,
        dateKind: "Date of opponent status change",
        party: ro.name,
        phase: "opposition",
        source: biblioSrc("opposition data (opponent-status WITHDRAWN)"),
        priority: 0,
      });
    }
  }

  // OD decisions from structured data
  const odDecisions: OppositionDecision[] = [];
  if (raw.oppositionRejectedDate) {
    const src = biblioSrc("opposition data (date-rejected)");
    odDecisions.push({ date: raw.oppositionRejectedDate, outcome: "rejected", sourceText: "Opposition rejected", source: src });
    candidates.push({
      type: "PATENT_MAINTAINED_AS_GRANTED",
      date: raw.oppositionRejectedDate,
      dateKind: "Date of rejection of the opposition (Register)",
      title: "Opposition Rejected",
      description: "Opposition rejected (Art. 101(2) EPC); patent maintained as granted.",
      phase: "opposition",
      source: src,
      priority: 0,
    });
  }
  if (raw.maintainedAmendedDate) {
    const src = biblioSrc("dates-rights-effective (patent-maintained-as-amended)");
    // If a Board decision precedes this date, the amended maintenance follows from
    // the appeal and is not a (new) Opposition Division decision.
    const followsAppeal = raw.appeals.some(
      (a) => a.decisionDate && compareIso(a.decisionDate, raw.maintainedAmendedDate) <= 0,
    );
    if (!followsAppeal) odDecisions.push({
      date: raw.maintainedAmendedDate,
      outcome: "maintained-amended",
      sourceText: "Patent maintained as amended",
      source: src,
    });
    candidates.push({
      type: "PATENT_MAINTAINED_AS_AMENDED",
      date: raw.maintainedAmendedDate,
      dateKind: "Date recorded in Register (patent maintained as amended)",
      phase: "opposition",
      source: src,
      priority: 0,
    });
  }

  // ── Procedural steps & dossier events (text-classified) ────────────────
  const hearings: { date: ISODate; phase: TimelinePhase; source: SourceReference }[] = [];
  const minutes: { date: ISODate; phase: TimelinePhase }[] = [];
  const stepDecisions: { date: ISODate; outcome: OppositionDecision["outcome"]; text: string; source: SourceReference }[] = [];
  const proprietorResponses: ISODate[] = [];
  const preliminaryOpinions: { date: ISODate; phase: TimelinePhase }[] = [];
  const appealStepCandidates: Candidate[] = [];

  for (const step of raw.proceduralSteps) {
    const text = stepDescription(step);
    const stepPhase = phaseFromStepPhase(step.phase, text); // null = examination, fees, … (not relevant)
    const dateOf = (type: string) => step.dates.find((x) => x.type === type)?.date ?? null;
    const src0 = docSrc(`procedural step ${step.code ?? ""}`.trim(), step.id, step.code);

    // ── Step codes verified against live OPS data (EP2962690) ──
    // ORAL: DATE_OF_REQUEST = date of the hearing; DATE_OF_DISPATCH = dispatch of the minutes.
    if (step.code === "ORAL" || /^oral proceedings$/i.test(text)) {
      if (!stepPhase || stepPhase === "grant" || stepPhase === "other") continue;
      const ph = stepPhase;
      const hearingDate = dateOf("DATE_OF_REQUEST");
      const minutesDate = dateOf("DATE_OF_DISPATCH");
      if (hearingDate) hearings.push({ date: hearingDate, phase: ph, source: src0 });
      if (minutesDate) {
        minutes.push({ date: minutesDate, phase: ph });
        const m: Candidate = {
          type: "OTHER",
          title: ph === "appeal" ? "Minutes of Appeal Oral Proceedings" : "Minutes of Oral Proceedings",
          date: minutesDate,
          dateKind: "Date of dispatch",
          phase: ph,
          source: src0,
          priority: 1,
          normText: `minutes ${step.id ?? minutesDate}`,
          key: false,
        };
        if (ph === "appeal") appealStepCandidates.push(m);
        else candidates.push(m);
      }
      if (hearingDate || minutesDate) continue;
    }
    // OBSO: invitation to the proprietor to file observations; DATE_OF_REPLY = proprietor's reply.
    if ((step.code === "OBSO" || /invitation to (the )?proprietor to file observations/i.test(text)) && stepPhase === "opposition") {
      const invited = dateOf("DATE_OF_DISPATCH");
      const reply = dateOf("DATE_OF_REPLY");
      if (invited) {
        candidates.push({
          type: "OTHER",
          title: "Proprietor Invited to Reply",
          date: invited,
          dateKind: "Date of dispatch",
          description: text,
          phase: "opposition",
          source: src0,
          priority: 1,
          normText: `obso ${step.id ?? invited}`,
          key: false,
        });
      }
      if (reply) {
        proprietorResponses.push(reply);
        candidates.push({
          type: "PROPRIETOR_RESPONSE",
          date: reply,
          dateKind: "Date of reply",
          description: "Reply of the patent proprietor to the notice(s) of opposition.",
          phase: "opposition",
          source: src0,
          priority: 1,
        });
      }
      if (invited || reply) continue;
    }
    // REVO: revocation of the patent. When the Register also records the date of revocation
    // (biblio) or a Board revoked the patent, this step only implements that decision and is
    // not a separate Opposition Division decision.
    if (step.code === "REVO" || /^revocation of the patent$/i.test(text)) {
      const boardRevoked = raw.appeals.some((a) => classifyAppealResult(a.result) === "revoked");
      if (raw.revocationDate || boardRevoked) {
        const effective = dateOf("DATE_EFFECTIVE");
        if (effective && !raw.revocationDate) {
          candidates.push({
            type: "PATENT_REVOKED",
            title: "Revocation Takes Effect",
            date: effective,
            dateKind: "Date effective",
            phase: "appeal",
            source: src0,
            priority: 1,
          });
        }
        continue;
      }
    }

    const preClass = classifyRecord({ text, phase: step.phase, dateType: null });
    if (!preClass) continue;
    const d = primaryStepDate(
      step,
      preClass.type.includes("ORAL_PROCEEDINGS"),
      preClass.type === "PROPRIETOR_RESPONSE",
    );
    if (!d) continue;
    const cls = classifyRecord({ text, phase: step.phase, dateType: d.type }) ?? preClass;
    const src = docSrc(`procedural step ${step.code ?? ""}`.trim(), step.id, step.code);
    const extra = step.texts.filter((t) => t.text !== text).map((t) => `${t.type ?? ""}: ${t.text}`.trim());
    const description = [text, step.result ? `Result: ${step.result}` : null, ...extra].filter(Boolean).join("\n");

    const c: Candidate = {
      type: cls.type,
      date: d.date,
      dateKind: humanDateType(d.type),
      phase: cls.phase,
      description,
      source: src,
      priority: 1,
      normText: text.toLowerCase(),
      title: cls.type === "OTHER" ? text : undefined,
    };

    if (cls.type.includes("ORAL_PROCEEDINGS")) {
      if (cls.isHearingDate) hearings.push({ date: d.date, phase: cls.phase, source: src });
      else if (/minutes/i.test(text)) minutes.push({ date: d.date, phase: cls.phase });
      else c.title = cls.phase === "appeal" ? "Summons to Appeal Oral Proceedings" : "Summons to Oral Proceedings";
      if (cls.isHearingDate) continue; // hearings are added below with scheduled/held state
      if (/minutes/i.test(text)) {
        c.title = cls.phase === "appeal" ? "Minutes of Appeal Oral Proceedings" : "Minutes of Oral Proceedings";
        c.key = false;
      }
    }
    if (cls.outcome && cls.phase === "opposition") {
      stepDecisions.push({ date: d.date, outcome: cls.outcome, text, source: src });
    } else if (cls.type === "OPPOSITION_DIVISION_DECISION") {
      const outcomeText = `${text} ${step.result ?? ""}`;
      const oc = classifyRecord({ text: outcomeText.replace(/decision/gi, ""), phase: step.phase, dateType: null })?.outcome;
      stepDecisions.push({ date: d.date, outcome: oc ?? "unknown", text: outcomeText.trim(), source: src });
    }
    if (cls.type === "PROPRIETOR_RESPONSE") proprietorResponses.push(d.date);
    if (cls.type === "PRELIMINARY_OPINION") preliminaryOpinions.push({ date: d.date, phase: cls.phase });

    if (cls.phase === "appeal") appealStepCandidates.push(c);
    else candidates.push(c);
  }

  for (const ev of raw.events) {
    if (!ev.date || !ev.text) continue;
    if (/^(change|deletion)\b/i.test(ev.text)) continue;
    const cls = classifyRecord({ text: ev.text, phase: null, dateType: null });
    if (!cls) continue;
    const text = ev.text.replace(/^new entry\s*:\s*/i, "");
    // "New entry: …" records are Register bookkeeping: their date is the date of the
    // entry, not the date of the procedural act. They are listed in "All Events" only.
    if (/^new entry\s*:/i.test(ev.text)) {
      const entry: Candidate = {
        type: "OTHER",
        date: ev.date,
        dateKind: "Date of Register entry (not the date of the act)",
        title: `Register entry: ${text}`,
        phase: cls.phase === "grant" ? "other" : cls.phase,
        description: ev.text,
        source: docSrc(`event ${ev.code ?? ""}`.trim(), ev.id, ev.code),
        priority: 2,
        normText: `entry ${text.toLowerCase()}`,
        key: false,
      };
      if (cls.phase === "appeal") appealStepCandidates.push(entry);
      else candidates.push(entry);
      continue;
    }
    // Structured opposition data (per opponent) takes precedence over Bulletin "Opposition filed" events.
    if (cls.type === "OPPOSITION_FILED" && raw.opponents.length > 0) continue;
    const c: Candidate = {
      type: cls.type,
      date: ev.date,
      dateKind: ev.gazetteNumber ? `Date of event (Bulletin ${ev.gazetteNumber})` : "Date of event",
      phase: cls.phase,
      description: text,
      source: docSrc(`event ${ev.code ?? ""}`.trim(), ev.id, ev.code),
      priority: 2,
      normText: text.toLowerCase(),
      title: cls.type === "OTHER" ? text : undefined,
      key: cls.type === "OTHER" ? false : undefined,
    };
    if (cls.type.includes("ORAL_PROCEEDINGS")) {
      // Events carry dispatch/entry dates, never hearing dates.
      c.title = /minutes/i.test(text) ? "Minutes of Oral Proceedings" : "Summons to Oral Proceedings";
      c.type = cls.phase === "appeal" ? "BOARD_COMMUNICATION" : cls.type;
    }
    if (cls.outcome && cls.phase === "opposition") {
      stepDecisions.push({ date: ev.date, outcome: cls.outcome, text, source: c.source! });
    }
    if (cls.phase === "appeal") appealStepCandidates.push(c);
    else candidates.push(c);
  }

  // Merge step-derived OD decisions (one per date, specific outcome wins)
  const decisionByDate = new Map<string, (typeof stepDecisions)[number]>();
  for (const sd of stepDecisions) {
    const prev = decisionByDate.get(sd.date);
    if (!prev || (prev.outcome === "unknown" && sd.outcome !== "unknown")) decisionByDate.set(sd.date, sd);
  }
  for (const sd of decisionByDate.values()) {
    if (odDecisions.some((d) => d.date === sd.date && (d.outcome === sd.outcome || sd.outcome === "unknown"))) continue;
    odDecisions.push({ date: sd.date, outcome: sd.outcome, sourceText: sd.text, source: sd.source });
  }

  // Hearings (state: scheduled / held / unknown)
  const hearingList: (Hearing & { phase: TimelinePhase })[] = [];
  for (const h of hearings) {
    if (hearingList.some((x) => x.date === h.date && x.phase === h.phase)) continue;
    const future = compareIso(h.date, today) > 0;
    const confirmed = minutes.some(
      (m) => m.phase === h.phase && compareIso(m.date, h.date) >= 0 && compareIso(m.date, addMonths(h.date, 3)) <= 0,
    );
    hearingList.push({ date: h.date, state: future ? "scheduled" : confirmed ? "held" : "unknown", source: h.source, phase: h.phase });
  }
  for (const h of hearingList) {
    const isAppeal = h.phase === "appeal";
    const c: Candidate = {
      type: h.state === "scheduled"
        ? isAppeal ? "APPEAL_ORAL_PROCEEDINGS_SCHEDULED" : "ORAL_PROCEEDINGS_SCHEDULED"
        : h.state === "held" ? (isAppeal ? "APPEAL_ORAL_PROCEEDINGS" : "ORAL_PROCEEDINGS_HELD")
        : isAppeal ? "APPEAL_ORAL_PROCEEDINGS" : "ORAL_PROCEEDINGS_SCHEDULED",
      date: h.date,
      dateKind: "Date of hearing",
      title:
        h.state === "scheduled"
          ? isAppeal ? "Appeal Oral Proceedings Scheduled" : "Oral Proceedings Scheduled"
          : h.state === "held"
            ? isAppeal ? "Appeal Oral Proceedings Held" : "Oral Proceedings Held"
            : isAppeal ? "Appeal Oral Proceedings" : "Oral Proceedings",
      description:
        h.state === "unknown"
          ? "Date of hearing as recorded. The source data does not confirm whether the hearing took place."
          : h.state === "scheduled"
            ? "Scheduled hearing (future date)."
            : "Hearing date; minutes of the oral proceedings are recorded.",
      phase: h.phase,
      scheduled: h.state === "scheduled",
      source: h.source,
      priority: 1,
    };
    if (isAppeal) appealStepCandidates.push(c);
    else candidates.push(c);
  }

  // ── Appeals ────────────────────────────────────────────────────────────
  // Several parties may appeal the same decision; the EPO files them under one
  // case number (e.g. 12 appeals under T 295/22). They are merged per case.
  const activeOpponents = opponents.filter((o) => o.epoStatus?.toUpperCase() !== "WITHDRAWN");
  const sortedRawAppeals = [...raw.appeals].sort((a, b) => compareIso(a.filingDate, b.filingDate));
  const byCase = new Map<string, typeof sortedRawAppeals>();
  sortedRawAppeals.forEach((ra, i) => {
    const key = ra.caseNumber?.replace(/\s/g, "").split("-")[0].toUpperCase() || `__${i}`;
    byCase.set(key, [...(byCase.get(key) ?? []), ra]);
  });
  const appeals: Appeal[] = [...byCase.values()].map((group) => {
    const ra = group[0];
    const withResult = [...group].filter((g) => g.result || g.decisionDate).sort((a, b) => compareIso(b.decisionDate, a.decisionDate))[0];
    const result = withResult?.result ?? null;
    const decisionDate = withResult?.decisionDate ?? null;
    const { caseNumber, board } = formatAppealNumber(ra.caseNumber);
    const outcome = classifyAppealResult(result);
    const roles = new Set(group.map((g) => appellantRoleFromResult(g.result)).filter(Boolean));
    const role = roles.size === 1 ? [...roles][0]! : null;
    let appellants: Party[] = [];
    let respondents: Party[] = [];
    let partiesDerived = false;
    if (role === "proprietor" || role === "applicant") {
      appellants = raw.applicants;
      respondents = ra.phase === "opposition" ? activeOpponents : [];
      partiesDerived = true;
    } else if (role === "opponent") {
      appellants = [{ name: "Opponent (not identified by name in Register data)" }];
      respondents = raw.applicants;
      partiesDerived = true;
    }
    const status: Appeal["status"] = outcome === "withdrawn" ? "withdrawn" : result || decisionDate ? "decided" : "pending";
    const src = biblioSrc(`appeal data ${ra.caseNumber ?? ""}`.trim());
    const filings = group.map((g) => ({ noticeDate: g.filingDate, feeDate: g.appealFeeDate, groundsDate: g.statementOfGroundsDate }));
    const earliest = (xs: (ISODate | null)[]) => xs.filter((x): x is ISODate => !!x).sort()[0] ?? null;
    return {
      caseNumber,
      rawCaseNumber: ra.caseNumber,
      board,
      phase: ra.phase,
      appellantRole: role,
      appellants,
      respondents,
      partiesDerived,
      dateOfFiling: earliest(filings.map((f) => f.noticeDate)),
      statementOfGroundsDate: earliest(filings.map((f) => f.groundsDate)),
      interlocutoryRevisionDate: earliest(group.map((g) => g.interlocutoryRevisionDate)),
      decisionDispatchDate: earliest(group.map((g) => g.decisionDispatchDate)),
      filings,
      communications: [],
      preliminaryOpinionDate: null,
      oralProceedings: [],
      decision:
        status === "decided"
          ? { date: decisionDate, outcome: outcome === "withdrawn" ? "unknown" : outcome, sourceText: result, source: src }
          : null,
      withdrawnDate: status === "withdrawn" ? decisionDate : null,
      status,
      decisionSearchUrl: caseNumber ? boardsOfAppealSearchUrl() : null,
      sources: [src],
    };
  });

  // Assign appeal-phase steps to the appeal whose filing date most recently precedes them.
  const appealFor = (date: ISODate): Appeal | null => {
    let found: Appeal | null = null;
    for (const a of appeals) if (!a.dateOfFiling || compareIso(a.dateOfFiling, date) <= 0) found = a;
    return found ?? appeals[0] ?? null;
  };
  for (const c of appealStepCandidates) {
    const a = appealFor(c.date);
    c.group = a?.caseNumber ?? null;
    if (a) {
      if (c.type === "BOARD_COMMUNICATION") a.communications.push({ date: c.date, text: c.description ?? c.title ?? "", source: c.source });
      if (c.type === "PRELIMINARY_OPINION") a.preliminaryOpinionDate = a.preliminaryOpinionDate ?? c.date;
      if (c.type === "APPEAL_ORAL_PROCEEDINGS" || c.type === "APPEAL_ORAL_PROCEEDINGS_SCHEDULED") {
        if (c.dateKind === "Date of hearing") {
          a.oralProceedings.push({
            date: c.date,
            state: c.scheduled ? "scheduled" : c.title?.includes("Held") ? "held" : "unknown",
            source: c.source,
          });
        }
      }
    }
    candidates.push(c);
  }

  for (const a of appeals) {
    const group = a.caseNumber;
    const roleLabel = a.appellantRole === "proprietor" ? "Proprietor" : a.appellantRole === "opponent" ? "Opponent" : a.appellantRole === "applicant" ? "Applicant" : null;
    const n = a.filings.length;
    const noticeDates = a.filings.map((f) => f.noticeDate).filter((x): x is ISODate => !!x).sort();
    const groundsDates = a.filings.map((f) => f.groundsDate).filter((x): x is ISODate => !!x).sort();
    const listDates = (ds: ISODate[]) => ds.map((x) => x.split("-").reverse().join(".")).join(", ");

    // Key Events: one summary node for the first notice of appeal and one for the first statement
    // of grounds. All Events: every appeal and every statement individually.
    const sortedFilings = [...a.filings].sort((x, y) => compareIso(x.noticeDate, y.noticeDate));
    if (noticeDates.length) {
      candidates.push({
        type: "NOTICE_OF_APPEAL",
        date: noticeDates[0],
        dateKind: n > 1 ? "Date of receipt of the first notice of appeal" : "Date of receipt of the notice of appeal",
        title: n > 1 ? `Appeals Filed (${n})` : "Notice of Appeal Filed",
        party: n > 1 ? a.caseNumber : roleLabel ? `Appellant: ${roleLabel}` : a.caseNumber,
        description: [a.caseNumber, a.board ? `Board ${a.board}` : null, n > 1 ? `Notices received: ${listDates(noticeDates)}` : null]
          .filter(Boolean)
          .join(" · "),
        phase: "appeal",
        source: a.sources[0],
        group,
        priority: 0,
        inAll: n === 1,
      });
    }
    if (groundsDates.length) {
      candidates.push({
        type: "STATEMENT_OF_GROUNDS",
        date: groundsDates[0],
        dateKind: groundsDates.length > 1 ? "Date of filing of the first statement of grounds" : "Date of filing of the statement of grounds",
        title: "Statement of Grounds Filed",
        party: groundsDates.length > 1 ? `First of ${groundsDates.length}` : null,
        description: groundsDates.length > 1 ? `Statements received: ${listDates(groundsDates)}` : null,
        phase: "appeal",
        source: a.sources[0],
        group,
        priority: 0,
        inAll: groundsDates.length === 1,
      });
    }
    if (n > 1) {
      sortedFilings.forEach((f, idx) => {
        if (f.noticeDate) {
          candidates.push({
            type: "NOTICE_OF_APPEAL",
            date: f.noticeDate,
            dateKind: "Date of receipt of the notice of appeal",
            title: `Appeal ${idx + 1} of ${n} Filed`,
            party: a.caseNumber,
            description: f.feeDate ? `Appeal fee paid: ${listDates([f.feeDate])}` : "No appeal fee payment recorded.",
            phase: "appeal",
            source: a.sources[0],
            group,
            priority: 0,
            key: false,
            normText: `appeal-${idx}`,
          });
        }
      });
    }
    if (groundsDates.length > 1) {
      sortedFilings.forEach((f, idx) => {
        if (f.groundsDate) {
          candidates.push({
            type: "STATEMENT_OF_GROUNDS",
            date: f.groundsDate,
            dateKind: "Date of filing of the statement of grounds",
            title: `Grounds of Appeal ${idx + 1} Filed`,
            party: a.caseNumber,
            phase: "appeal",
            source: a.sources[0],
            group,
            priority: 0,
            key: false,
            normText: `grounds-${idx}`,
          });
        }
      });
    }
    if (a.interlocutoryRevisionDate) {
      candidates.push({
        type: "OTHER",
        title: "Interlocutory Revision",
        date: a.interlocutoryRevisionDate,
        dateKind: "Date of interlocutory revision",
        phase: "appeal",
        source: a.sources[0],
        group,
        priority: 0,
        normText: "interlocutory revision",
      });
    }
    if (a.decisionDispatchDate) {
      candidates.push({
        type: "OTHER",
        title: "Board of Appeal Decision Dispatched",
        date: a.decisionDispatchDate,
        dateKind: "Date of dispatch of the decision",
        phase: "appeal",
        source: a.sources[0],
        group,
        priority: 0,
        normText: "dispatch of decision boa",
      });
    }
    if (a.status === "withdrawn" && a.withdrawnDate) {
      candidates.push({
        type: "APPEAL_WITHDRAWN",
        date: a.withdrawnDate,
        dateKind: "Date recorded in Register",
        description: a.decision?.sourceText ?? null,
        phase: "appeal",
        source: a.sources[0],
        group,
        priority: 0,
      });
    }
    if (a.decision?.date) {
      const oc = a.decision.outcome;
      candidates.push({
        type: oc === "remitted" ? "CASE_REMITTED" : "BOARD_DECISION",
        date: a.decision.date,
        dateKind: "Date of decision",
        title: oc === "remitted" ? "Case Remitted to Opposition Division" : BOARD_TITLE[oc] ?? "Board of Appeal Decision",
        description: a.decision.sourceText ? `Register: "${a.decision.sourceText}"` : null,
        party: a.caseNumber,
        phase: "appeal",
        source: a.sources[0],
        group,
        priority: 0,
      });
    }
  }

  // Petitions for review (Art. 112a EPC)
  const petitions: PetitionForReview[] = raw.petitions.map((p) => {
    const number = formatAppealNumber(p.number).caseNumber;
    const appealCase = formatAppealNumber(p.appealNumber).caseNumber;
    const petitioner =
      p.petitioner && /^APPR$/i.test(p.petitioner) ? "Proprietor" : p.petitioner && /^OPPO$/i.test(p.petitioner) ? "Opponent" : p.petitioner;
    const src = biblioSrc(`petition for review ${p.number ?? ""}`.trim());
    if (p.filingDate) {
      candidates.push({
        type: "OTHER",
        title: "Petition for Review Filed",
        date: p.filingDate,
        dateKind: "Date of filing of the petition for review",
        party: [number, petitioner ? `Petitioner: ${petitioner}` : null].filter(Boolean).join(" · ") || null,
        description: `Petition for review (Art. 112a EPC)${appealCase ? ` concerning ${appealCase}` : ""}. No suspensive effect (Art. 112a(3) EPC).`,
        phase: "appeal",
        source: src,
        group: number,
        priority: 0,
        key: true,
        normText: `petition filed ${p.number}`,
      });
    }
    if (p.decisionDate) {
      candidates.push({
        type: "OTHER",
        title: /inadmissible|unallowable|unsubstantiated|rejected/i.test(p.decisionText ?? "")
          ? "Petition for Review Rejected"
          : "Petition for Review Decided",
        date: p.decisionDate,
        dateKind: "Date of decision of the Enlarged Board of Appeal",
        party: number,
        description: p.decisionText,
        phase: "appeal",
        source: src,
        group: number,
        priority: 0,
        key: true,
        normText: `petition decision ${p.number}`,
      });
    }
    return {
      number,
      appealCaseNumber: appealCase,
      petitioner,
      filingDate: p.filingDate,
      decisionDate: p.decisionDate,
      decisionText: p.decisionText,
      status: p.decisionDate ? "decided" : "pending",
      source: src,
    };
  });

  // Synthesize the OD decision when an opposition appeal implies one but it is not in the data.
  const oppositionAppeals = appeals.filter((a) => a.phase === "opposition" || (a.phase === null && !!grantDate));
  if (odDecisions.length === 0 && oppositionAppeals.length > 0) {
    odDecisions.push({
      date: null,
      outcome: "unknown",
      sourceText:
        "An appeal against an Opposition Division decision is recorded; the decision itself (date and outcome) is not included in the retrieved Register data.",
      source: null,
    });
    warnings.push("The Opposition Division decision (date and outcome) is not included in the retrieved Register data.");
  }

  // Revocation recorded in the Register
  if (raw.revocationDate) {
    candidates.push({
      type: "PATENT_REVOKED",
      date: raw.revocationDate,
      title: "Revocation Takes Effect",
      dateKind: "Date of revocation (Register)",
      phase: oppositionAppeals.length ? "appeal" : "opposition",
      description: "Date of revocation as recorded in the European Patent Register.",
      source: biblioSrc("date-of-revocation"),
      group: oppositionAppeals.at(-1)?.caseNumber ?? null,
      priority: 0,
    });
  }

  // ── Legal status ───────────────────────────────────────────────────────
  const oppositionFiled =
    opponents.length > 0 || candidates.some((c) => c.type === "OPPOSITION_FILED") || oppositionAppeals.length > 0
      ? true
      : raw.constituentsPresent.biblio
        ? false
        : null;

  const epoStatusText = raw.statuses[0]?.text ?? null;
  // The Bulletin event is the evidence when the biblio has no "date-terminated" field.
  const terminated = raw.oppositionTerminatedDate ?? raw.events.find((e) => /^opposition procedure terminated/i.test(e.text ?? ""))?.date ?? null;
  const status = classifyLegalStatus({
    today,
    grantDate,
    oppositionDeadline,
    oppositionFiled,
    noOppositionEvidence,
    odDecisions,
    appeals: oppositionAppeals,
    examinationAppeals: appeals.filter((a) => a.phase === "examination"),
    oppositionClosedWithoutDecision: terminated
      ? { date: terminated, text: "Opposition procedure terminated" }
      : null,
    epoStatusText,
    revocationDate: raw.revocationDate,
  });

  for (const p of petitions) {
    if (p.status === "pending") {
      status.reasoning.push(
        `Petition for review ${p.number ?? ""} pending. It has no suspensive effect (Art. 112a(3) EPC); the Board's decision remains final unless set aside.`.replace("  ", " "),
      );
      status.detail = [status.detail, `Petition for review ${p.number ?? ""} pending`.replace("  ", " ")].filter(Boolean).join(" · ");
    } else {
      status.reasoning.push(
        `Petition for review ${p.number ?? ""} decided on ${p.decisionDate}${p.decisionText ? `: ${p.decisionText.replace(/\.$/, "")}` : ""}.`.replace("  ", " "),
      );
    }
  }

  // ── Opposition object ──────────────────────────────────────────────────
  const oppositionDataAvailable = raw.constituentsPresent.biblio;
  const opposition: Opposition | null = oppositionFiled
    ? {
        opponents,
        grounds: [],
        proprietorResponseDate: proprietorResponses.sort()[0] ?? null,
        preliminaryOpinionDate: preliminaryOpinions.filter((p) => p.phase === "opposition").map((p) => p.date).sort()[0] ?? null,
        oralProceedings: hearingList
          .filter((h) => h.phase === "opposition")
          .map((h) => ({ date: h.date, state: h.state, source: h.source })),
        decisions: odDecisions.sort((a, b) => compareIso(a.date, b.date)),
        status: status.code,
        sources: [biblioSrc("opposition data")],
      }
    : null;
  if (!raw.constituentsPresent.proceduralSteps) warnings.push("Procedural steps were not available; the timeline may be incomplete.");
  if (!raw.constituentsPresent.events) warnings.push("Register events were not available; the timeline may be incomplete.");

  // ── Timeline ───────────────────────────────────────────────────────────
  const timeline = finalizeTimeline(candidates, status);

  return {
    query: opts.query,
    normalizedNumber: num.display,
    patent,
    status,
    oppositions: opposition,
    oppositionDataAvailable,
    appeals,
    appealDataAvailable: raw.constituentsPresent.biblio,
    petitions,
    timeline,
    dataQuality: { missing, warnings, constituents: opts.constituents },
    retrievedAt: now.toISOString(),
    dataSource: opts.dataSource,
  };
}

const TYPE_ORDER: TimelineEventType[] = [
  "PATENT_GRANTED",
  "OPPOSITION_FILED",
  "OPPOSITION_WITHDRAWN",
  "OPPOSITION_DEADLINE",
  "NO_OPPOSITION_FILED",
  "PROPRIETOR_RESPONSE",
  "PRELIMINARY_OPINION",
  "ORAL_PROCEEDINGS_SCHEDULED",
  "ORAL_PROCEEDINGS_HELD",
  "OPPOSITION_DIVISION_DECISION",
  "PATENT_MAINTAINED_AS_GRANTED",
  "PATENT_MAINTAINED_AS_AMENDED",
  "NOTICE_OF_APPEAL",
  "STATEMENT_OF_GROUNDS",
  "BOARD_COMMUNICATION",
  "APPEAL_ORAL_PROCEEDINGS_SCHEDULED",
  "APPEAL_ORAL_PROCEEDINGS",
  "BOARD_DECISION",
  "CASE_REMITTED",
  "APPEAL_WITHDRAWN",
  "PATENT_REVOKED",
  "FINAL_DECISION",
  "OTHER",
];

function baseTone(c: Candidate): TimelineTone {
  if (c.type === "PATENT_GRANTED") return "grant";
  if (c.type === "NO_OPPOSITION_FILED") return "positive";
  if (c.phase === "appeal") return "appeal";
  if (c.phase === "opposition") return "opposition";
  return "neutral";
}

function hashId(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function finalizeTimeline(candidates: Candidate[], status: LegalStatus): TimelineEvent[] {
  const statusCode = status.code;
  // De-duplicate: same fact from several sources → keep the preferred (structured) one.
  const sorted = [...candidates].sort((a, b) => a.priority - b.priority);
  const kept = new Map<string, Candidate>();
  for (const c of sorted) {
    let key: string;
    if (SINGLETON.has(c.type)) key = c.type;
    else if (c.type === "OTHER") key = `OTHER|${c.date}|${(c.normText ?? c.title ?? "").replace(/\W+/g, " ").trim()}`;
    else key = `${c.type}|${c.date}|${c.group ?? ""}|${c.title ?? ""}|${c.normText ?? ""}`;
    // Generic OD decision on the same date as a specific outcome → drop generic.
    if (c.type === "OPPOSITION_DIVISION_DECISION") {
      const specific = [...kept.values()].some(
        (k) => k.date === c.date && ["PATENT_MAINTAINED_AS_GRANTED", "PATENT_MAINTAINED_AS_AMENDED", "PATENT_REVOKED"].includes(k.type),
      );
      if (specific) continue;
    }
    // Same type+date from a lower-priority source with a different title → also duplicate.
    const looseKey = `${c.type}|${c.date}|${c.group ?? ""}`;
    if (c.type !== "OTHER" && !SINGLETON.has(c.type) && [...kept.values()].some((k) => `${k.type}|${k.date}|${k.group ?? ""}` === looseKey && k.priority < c.priority)) {
      continue;
    }
    if (!kept.has(key)) kept.set(key, c);
  }

  const events: TimelineEvent[] = [...kept.values()].map((c) => {
    const key = `${c.type}|${c.date}|${c.group ?? ""}|${c.title ?? ""}|${c.normText ?? ""}`;
    return {
      id: hashId(key),
      type: c.type,
      date: c.date,
      dateKind: c.dateKind,
      title: c.title ?? EVENT_TITLES[c.type],
      description: c.description ?? null,
      party: c.party ?? null,
      phase: c.phase,
      tone: baseTone(c),
      key: c.key ?? !NON_KEY.has(c.type),
      inAll: c.inAll ?? true,
      scheduled: !!c.scheduled,
      provenance: c.provenance ?? "epo",
      source: c.source,
      group: c.group ?? null,
    };
  });

  events.sort((a, b) => {
    const d = compareIso(a.date, b.date);
    if (d !== 0) return d;
    return TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type);
  });

  // Final outcome colouring (green = favourable final, red = final revocation).
  const decisionTypes: TimelineEventType[] = [
    "BOARD_DECISION",
    "PATENT_REVOKED",
    "PATENT_MAINTAINED_AS_GRANTED",
    "PATENT_MAINTAINED_AS_AMENDED",
    "OPPOSITION_DIVISION_DECISION",
  ];
  const lastDecision = [...events].reverse().find((e) => decisionTypes.includes(e.type));
  if (statusCode === "FINALLY_REVOKED") {
    // Only the final revocation is red. An OD revocation that was appealed was not
    // final when issued (Art. 106(1) EPC) and keeps its phase colour.
    const registerRevocation = events.find((e) => e.source?.recordId === "biblio:date-of-revocation");
    const finalEvent = registerRevocation ?? lastDecision;
    if (finalEvent) finalEvent.tone = "negative";
    const lastBoard = [...events].reverse().find((e) => e.type === "BOARD_DECISION");
    if (lastBoard && /revoked|dismissed/i.test(lastBoard.title)) {
      lastBoard.tone = "negative";
      if (!lastBoard.title.endsWith("(final)")) lastBoard.title = `${lastBoard.title} (final)`;
    }
  } else if (
    (statusCode === "MAINTAINED_AS_GRANTED" || statusCode === "MAINTAINED_AS_AMENDED") &&
    !/not yet final/i.test(status.detail ?? "")
  ) {
    if (lastDecision) lastDecision.tone = "positive";
  }
  return events;
}
