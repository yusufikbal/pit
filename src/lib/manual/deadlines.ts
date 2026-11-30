/**
 * Calculation of opposition and appeal time limits from manually entered dates.
 *
 * | Time limit                         | Basis                     | Start                                  | Period |
 * |------------------------------------|---------------------------|----------------------------------------|--------|
 * | Opposition period                  | Art. 99(1) EPC            | Publication of the mention of grant    | 9 m    |
 * | Final date for written submissions | Rule 116(1) EPC           | Set in the summons (entered, not calc.) | —      |
 * | Notice of appeal + appeal fee      | Art. 108, 1st/2nd sent.   | Notification of the decision           | 2 m    |
 * | Statement of grounds of appeal     | Art. 108, 3rd sentence    | Notification of the decision           | 4 m    |
 * | Reply to the statement of grounds  | Art. 12(1)(c) RPBA 2020   | Notification of the statement          | 4 m    |
 * | Petition for review                | Art. 112a(4) EPC          | Notification of the Board's decision   | 2 m    |
 * | Fee/translations after amendment   | Rule 82(2) EPC            | Notification of the communication      | 3 m    |
 * | Custom time limit set by the EPO   | e.g. Rule 79(1), 81(2)    | Notification of the communication      | entered |
 *
 * Deemed notification: Rule 126(2)/127(2) EPC (see epoTime.ts).
 * Expiry on Saturday/Sunday is extended to Monday (Rule 134(1) EPC);
 * EPO closing days are not included.
 */
import { compareIso, parseEpoDate } from "../dates";
import type { Deadline, DeadlineState, ISODate, TimelinePhase } from "../types";
import { daysBetween, deemedNotification, periodEnd } from "./epoTime";
import type { ManualCase } from "./model";

export const DUE_SOON_DAYS = 14;

export const d = (s: string | null | undefined): ISODate | null => (s ? parseEpoDate(s.trim()) : null);

interface MakeArgs {
  id: string;
  label: string;
  legalBasis: string;
  phase: TimelinePhase;
  triggerLabel: string;
  triggerDate: ISODate;
  startDate: ISODate;
  startBasis: string | null;
  months: number | null;
  /** For dates set by the EPO (no calculation). */
  fixedDate?: ISODate;
  metBy?: { label: string; date: ISODate } | null;
  note?: string | null;
  group?: string | null;
  today: ISODate;
}

function make(a: MakeArgs): Deadline {
  const rolled = a.fixedDate
    ? { date: a.fixedDate, rawDate: a.fixedDate, extended: false }
    : periodEnd(a.startDate, a.months!);
  const daysRemaining = daysBetween(a.today, rolled.date);
  let state: DeadlineState;
  if (a.metBy) state = compareIso(a.metBy.date, rolled.date) <= 0 ? "met" : "late";
  else if (daysRemaining < 0) state = "ended";
  else if (daysRemaining <= DUE_SOON_DAYS) state = "due-soon";
  else state = "upcoming";
  return {
    id: a.id,
    label: a.label,
    legalBasis: a.legalBasis,
    phase: a.phase,
    trigger: { label: a.triggerLabel, date: a.triggerDate },
    startBasis: a.startBasis,
    period: a.months === null ? null : `${a.months} months`,
    rawDate: rolled.rawDate,
    dueDate: rolled.date,
    extended: rolled.extended,
    state,
    daysRemaining,
    metBy: a.metBy ?? null,
    note: a.note ?? null,
    group: a.group ?? null,
  };
}

const ADVERSELY_AFFECTED: Record<string, string> = {
  revoked: "Adversely affected (Art. 107 EPC): the proprietor.",
  rejected: "Adversely affected (Art. 107 EPC): the opponent(s).",
  "maintained-amended": "Adversely affected (Art. 107 EPC): proprietor and/or opponent(s), depending on their requests.",
};

export function computeDeadlines(c: ManualCase, today: ISODate): { deadlines: Deadline[]; warnings: string[] } {
  const out: Deadline[] = [];
  const warnings: string[] = [];
  const grant = d(c.grantDate);

  // Opposition period — Art. 99(1) EPC
  if (grant) {
    const filings = c.oppositions.map((o) => ({ o, date: d(o.filingDate) })).filter((x) => x.date) as {
      o: ManualCase["oppositions"][number];
      date: ISODate;
    }[];
    const earliestFiling = filings.map((f) => f.date).sort()[0] ?? null;
    const dl = make({
      id: "opposition-period",
      label: "End of opposition period",
      legalBasis: "Art. 99(1) EPC",
      phase: "opposition",
      triggerLabel: "Publication of the mention of grant",
      triggerDate: grant,
      startDate: grant,
      startBasis: null,
      months: 9,
      note: "Notice of opposition and opposition fee within 9 months. EPO closing days (Rule 134(1)) must be checked separately.",
      metBy: earliestFiling ? { label: filings.length > 1 ? `Opposition filed (${filings.length})` : "Opposition filed", date: earliestFiling } : null,
      today,
    });
    out.push(dl);
    for (const f of filings) {
      if (compareIso(f.date, dl.dueDate) > 0) {
        warnings.push(
          `Opposition by ${f.o.opponent || "an opponent"} (${f.date}) is dated after the end of the opposition period (${dl.dueDate}).`,
        );
      }
      if (compareIso(f.date, grant) < 0) {
        warnings.push(`Opposition by ${f.o.opponent || "an opponent"} is dated before the mention of grant.`);
      }
    }
  }

  // Opposition Division rounds (sorted by decision date)
  const rounds = c.odRounds
    .map((r) => ({ r, decision: d(r.decisionDate) }))
    .sort((a, b) => compareIso(a.decision, b.decision));
  const appeals = c.appeals.map((a) => ({ a, notice: d(a.noticeDate) }));

  rounds.forEach(({ r, decision }, idx) => {
    const roundNo = rounds.length > 1 ? ` (round ${idx + 1})` : "";
    const summons = d(r.summonsDispatchDate);
    const r116 = d(r.rule116Date);
    if (r116) {
      out.push(
        make({
          id: `${r.id}-r116`,
          label: `Final date for written submissions${roundNo}`,
          legalBasis: "Rule 116(1) EPC",
          phase: "opposition",
          triggerLabel: "Summons to oral proceedings",
          triggerDate: summons ?? r116,
          startDate: r116,
          startBasis: null,
          months: null,
          fixedDate: r116,
          note: "Date set by the Opposition Division in the summons (entered, not calculated). Late submissions may be disregarded.",
          today,
        }),
      );
    }

    if (!decision || !r.outcome) return;
    const notif = deemedNotification(decision, d(r.notificationDate));
    const nextDecision = rounds[idx + 1]?.decision ?? null;
    const appealsOnThis = appeals
      .filter((x) => x.notice && compareIso(x.notice, decision) >= 0 && (!nextDecision || compareIso(x.notice, nextDecision) < 0))
      .sort((a, b) => compareIso(a.notice, b.notice));
    const firstAppeal = appealsOnThis[0];
    const firstGrounds = appealsOnThis
      .map((x) => d(x.a.groundsDate))
      .filter((x): x is ISODate => !!x)
      .sort()[0];

    const noticeLimit = periodEnd(notif.date, 2).date;
    for (const x of appealsOnThis) {
      if (compareIso(x.notice, noticeLimit) > 0) {
        warnings.push(`A notice of appeal (${x.notice}) is dated after the end of the appeal period (${noticeLimit}).`);
      }
    }
    out.push(
      make({
        id: `${r.id}-appeal`,
        label: `Notice of appeal and appeal fee${roundNo}`,
        legalBasis: "Art. 108, 1st and 2nd sentence EPC",
        phase: "appeal",
        triggerLabel: "Notification of the Opposition Division decision",
        triggerDate: decision,
        startDate: notif.date,
        startBasis: notif.basis,
        months: 2,
        metBy: firstAppeal ? { label: "Notice of appeal filed", date: firstAppeal.notice! } : null,
        note: `${ADVERSELY_AFFECTED[r.outcome]} The appeal is deemed filed only once the appeal fee is paid.`,
        today,
      }),
    );
    out.push(
      make({
        id: `${r.id}-grounds`,
        label: `Statement of grounds of appeal${roundNo}`,
        legalBasis: "Art. 108, 3rd sentence EPC",
        phase: "appeal",
        triggerLabel: "Notification of the Opposition Division decision",
        triggerDate: decision,
        startDate: notif.date,
        startBasis: notif.basis,
        months: 4,
        metBy: firstGrounds ? { label: "Statement of grounds filed", date: firstGrounds } : null,
        note: "Without a statement of grounds in time, the appeal is rejected as inadmissible (Rule 101(1) EPC).",
        today,
      }),
    );

    if (r.outcome === "maintained-amended") {
      const r82 = d(r.rule82Date);
      if (r82) {
        const n82 = deemedNotification(r82, null);
        out.push(
          make({
            id: `${r.id}-r82`,
            label: `Publishing fee and translations of amended claims${roundNo}`,
            legalBasis: "Rule 82(2) EPC",
            phase: "opposition",
            triggerLabel: "Communication under Rule 82(2) EPC",
            triggerDate: r82,
            startDate: n82.date,
            startBasis: n82.basis,
            months: 3,
            note: "If missed, the acts may still be performed within 2 months of a further communication, with a surcharge (Rule 82(3) EPC).",
            today,
          }),
        );
      }
    }
  });

  // Appeals
  c.appeals.forEach((a) => {
    const group = a.caseNumber.trim() || null;
    const label = (s: string) => (group ? `${s} (${group})` : s);
    const notice = d(a.noticeDate);

    const groundsNotified = d(a.groundsNotifiedDate);
    if (groundsNotified && a.outcome !== "withdrawn") {
      const n = deemedNotification(groundsNotified, null);
      out.push(
        make({
          id: `${a.id}-reply`,
          label: label("Reply to the statement of grounds"),
          legalBasis: "Art. 12(1)(c) RPBA 2020",
          phase: "appeal",
          triggerLabel: "Notification of the statement of grounds",
          triggerDate: groundsNotified,
          startDate: n.date,
          startBasis: n.basis,
          months: 4,
          note: "For the respondent(s). Extension up to 6 months only in exceptional cases on a reasoned request (Art. 12(7) RPBA).",
          group,
          today,
        }),
      );
    }

    const decision = d(a.decisionDate);
    if (decision && a.outcome && a.outcome !== "withdrawn") {
      const written = d(a.dispatchDate ?? "") ?? decision;
      const n = deemedNotification(written, d(a.notificationDate));
      const petition = d(a.petitionDate ?? "");
      out.push(
        make({
          id: `${a.id}-112a`,
          label: label("Petition for review"),
          legalBasis: "Art. 112a(4) EPC",
          phase: "appeal",
          triggerLabel: d(a.dispatchDate ?? "") ? "Notification of the written Board of Appeal decision" : "Notification of the Board of Appeal decision",
          triggerDate: written,
          startDate: n.date,
          startBasis: n.basis,
          months: 2,
          metBy: petition ? { label: "Petition for review filed", date: petition } : null,
          note: "Extraordinary remedy, limited to fundamental procedural defects (Art. 112a(2) EPC). Not a further appeal; no suspensive effect.",
          group,
          today,
        }),
      );
    }

    if (notice && rounds.length === 0) {
      warnings.push(`Appeal ${group ?? ""} has no Opposition Division decision entered; appeal time limits cannot be checked.`.replace("  ", " "));
    }
  });

  // Custom limits (e.g. Rule 79(1) reply of the proprietor)
  c.customLimits.forEach((l) => {
    const comm = d(l.communicationDate);
    const months = Number(l.months);
    if (!comm || !Number.isFinite(months) || months <= 0 || months > 24) return;
    const n = deemedNotification(comm, null);
    const done = d(l.doneDate);
    out.push(
      make({
        id: l.id,
        label: l.label.trim() || "Time limit set by the EPO",
        legalBasis: "Time limit set by the EPO (Rule 132 EPC)",
        phase: "opposition",
        triggerLabel: "Communication",
        triggerDate: comm,
        startDate: n.date,
        startBasis: n.basis,
        months,
        metBy: done ? { label: "Act performed", date: done } : null,
        today,
      }),
    );
  });

  out.sort((x, y) => compareIso(x.dueDate, y.dueDate));
  return { deadlines: out, warnings };
}

/** Exposed for the classifier: Art. 108 period end of the latest decision. */
export function latestAppealPeriodEnd(deadlines: Deadline[], c: ManualCase): ISODate | null {
  const latest = c.odRounds
    .filter((r) => d(r.decisionDate) && r.outcome)
    .sort((a, b) => compareIso(d(a.decisionDate), d(b.decisionDate)))
    .at(-1);
  if (!latest) return null;
  return deadlines.find((x) => x.id === `${latest.id}-appeal`)?.dueDate ?? null;
}

