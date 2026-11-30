import { describe, expect, it } from "vitest";
import { buildManualResult } from "../buildManualResult";
import { computeDeadlines } from "../deadlines";
import { deemedNotification, periodEnd, rollForwardWeekend } from "../epoTime";
import { emptyAppeal, emptyCase, emptyOdRound, emptyOpposition, type ManualCase } from "../model";

describe("EPC time arithmetic", () => {
  it("deemed notification: 10-day rule before 01.11.2023, date of document from then on", () => {
    expect(deemedNotification("2023-10-20").date).toBe("2023-10-30");
    expect(deemedNotification("2023-11-01").date).toBe("2023-11-01");
    expect(deemedNotification("2024-03-05").date).toBe("2024-03-05");
    expect(deemedNotification("2024-03-05", "2024-03-20").date).toBe("2024-03-20");
  });

  it("Rule 134(1): weekend expiry moves to Monday", () => {
    expect(rollForwardWeekend("2023-11-11")).toEqual({ date: "2023-11-13", rawDate: "2023-11-11", extended: true });
    expect(rollForwardWeekend("2024-03-15").extended).toBe(false);
  });

  it("Rule 131(4): month-end", () => {
    expect(periodEnd("2024-12-31", 2).rawDate).toBe("2025-02-28");
    expect(periodEnd("2024-05-29", 9).rawDate).toBe("2025-02-28");
  });
});

function caseWith(p: Partial<ManualCase> = {}): ManualCase {
  return { ...emptyCase("EP3689365B1"), grantDate: "29.05.2024", title: "Test", proprietor: "Prop AG", ...p };
}

describe("computeDeadlines", () => {
  it("opposition period: 9 months from mention of grant", () => {
    const { deadlines } = computeDeadlines(caseWith(), "2024-06-01");
    const op = deadlines.find((x) => x.id === "opposition-period")!;
    expect(op.dueDate).toBe("2025-02-28");
    expect(op.state).toBe("upcoming");
    expect(op.legalBasis).toBe("Art. 99(1) EPC");
  });

  it("appeal time limits from the OD decision (new notification rule)", () => {
    const r = { ...emptyOdRound(), outcome: "revoked" as const, decisionDate: "15.01.2024" };
    const { deadlines } = computeDeadlines(caseWith({ odRounds: [r] }), "2024-02-01");
    const notice = deadlines.find((x) => x.id === `${r.id}-appeal`)!;
    const grounds = deadlines.find((x) => x.id === `${r.id}-grounds`)!;
    expect(notice.dueDate).toBe("2024-03-15");
    expect(grounds.dueDate).toBe("2024-05-15");
    expect(notice.note).toMatch(/proprietor/);
    expect(notice.state).toBe("upcoming");
  });

  it("old 10-day rule + weekend extension", () => {
    const r = { ...emptyOdRound(), outcome: "rejected" as const, decisionDate: "01.09.2023" };
    const { deadlines } = computeDeadlines(caseWith({ grantDate: "01.01.2021", odRounds: [r] }), "2023-09-05");
    const notice = deadlines.find((x) => x.id === `${r.id}-appeal`)!;
    expect(notice.rawDate).toBe("2023-11-11"); // 11.09.2023 + 2 months = Saturday
    expect(notice.dueDate).toBe("2023-11-13");
    expect(notice.extended).toBe(true);
    expect(notice.startBasis).toMatch(/10th day/);
  });

  it("met / late / ended / due-soon states", () => {
    const r = { ...emptyOdRound(), outcome: "revoked" as const, decisionDate: "15.01.2024" };
    const ontime = { ...emptyAppeal(), noticeDate: "10.03.2024", groundsDate: "20.05.2024" };
    let { deadlines } = computeDeadlines(caseWith({ odRounds: [r], appeals: [ontime] }), "2024-06-01");
    expect(deadlines.find((x) => x.id === `${r.id}-appeal`)!.state).toBe("met");
    expect(deadlines.find((x) => x.id === `${r.id}-grounds`)!.state).toBe("late");

    ({ deadlines } = computeDeadlines(caseWith({ odRounds: [r] }), "2024-06-01"));
    expect(deadlines.find((x) => x.id === `${r.id}-appeal`)!.state).toBe("ended");
    ({ deadlines } = computeDeadlines(caseWith({ odRounds: [r] }), "2024-03-05"));
    expect(deadlines.find((x) => x.id === `${r.id}-appeal`)!.state).toBe("due-soon");
  });

  it("appeal limits: reply (RPBA 12(1)(c)) and petition for review (Art. 112a)", () => {
    const a = { ...emptyAppeal(), noticeDate: "01.03.2024", groundsNotifiedDate: "10.06.2024", outcome: "dismissed" as const, decisionDate: "02.12.2025" };
    const { deadlines } = computeDeadlines(caseWith({ appeals: [a] }), "2025-12-03");
    expect(deadlines.find((x) => x.id === `${a.id}-reply`)!.dueDate).toBe("2024-10-10");
    expect(deadlines.find((x) => x.id === `${a.id}-112a`)!.dueDate).toBe("2026-02-02");
  });

  it("Rule 116(1) date is taken as entered; custom limit computed", () => {
    const r = { ...emptyOdRound(), summonsDispatchDate: "01.02.2024", rule116Date: "06.04.2024" };
    const lim = { id: "lim1", label: "Reply to notice of opposition (Rule 79(1))", communicationDate: "01.07.2024", months: "4", doneDate: "" };
    const { deadlines } = computeDeadlines(caseWith({ odRounds: [r], customLimits: [lim] }), "2024-07-02");
    expect(deadlines.find((x) => x.id === `${r.id}-r116`)!.dueDate).toBe("2024-04-06");
    expect(deadlines.find((x) => x.id === "lim1")!.dueDate).toBe("2024-11-01");
  });

  it("warns about an opposition filed after the period", () => {
    const o = { ...emptyOpposition(), opponent: "Late GmbH", filingDate: "03.03.2025" };
    const { warnings } = computeDeadlines(caseWith({ oppositions: [o] }), "2025-04-01");
    expect(warnings.join(" ")).toMatch(/after the end of the opposition period/);
  });
});

describe("buildManualResult — status from entered data", () => {
  const today = new Date("2026-11-30T12:00:00Z");
  const opp = { ...emptyOpposition(), opponent: "Opp AG", filingDate: "01.12.2024" };

  it("grant only, within 9 months → opposition period open", () => {
    const r = buildManualResult(caseWith({ grantDate: "01.06.2026" }), today);
    expect(r.status.code).toBe("OPPOSITION_PERIOD_OPEN");
    expect(r.status.verified).toBe(false);
    expect(r.dataSource).toBe("manual");
  });

  it("revoked, appeal period running → revoked, appeal period open (exact end)", () => {
    const od = { ...emptyOdRound(), outcome: "revoked" as const, decisionDate: "20.11.2026" };
    const r = buildManualResult(caseWith({ oppositions: [opp], odRounds: [od] }), today);
    expect(r.status.code).toBe("REVOKED_APPEAL_PERIOD_OPEN");
    expect(r.status.reasoning.join(" ")).toMatch(/2027-01-20/);
  });

  it("revoked, no appeal, period over → finally revoked (based on entered data)", () => {
    const od = { ...emptyOdRound(), outcome: "revoked" as const, decisionDate: "15.01.2025" };
    const r = buildManualResult(caseWith({ oppositions: [opp], odRounds: [od] }), today);
    expect(r.status.code).toBe("FINALLY_REVOKED");
    expect(r.status.verified).toBe(false);
    expect(r.status.reasoning[0]).toMatch(/manually entered/);
  });

  it("revoked, appeal pending → appeal pending (suspensive effect)", () => {
    const od = { ...emptyOdRound(), outcome: "revoked" as const, decisionDate: "15.01.2025" };
    const ap = { ...emptyAppeal(), caseNumber: "T 123/25", appellantRole: "proprietor" as const, noticeDate: "10.03.2025" };
    const r = buildManualResult(caseWith({ oppositions: [opp], odRounds: [od], appeals: [ap] }), today);
    expect(r.status.code).toBe("APPEAL_PENDING");
    expect(r.appeals[0].respondents.map((p) => p.name)).toEqual(["Opp AG"]);
  });

  it("appeal dismissed against revocation → finally revoked", () => {
    const od = { ...emptyOdRound(), outcome: "revoked" as const, decisionDate: "15.01.2025" };
    const ap = { ...emptyAppeal(), noticeDate: "10.03.2025", outcome: "dismissed" as const, decisionDate: "01.10.2026" };
    expect(buildManualResult(caseWith({ oppositions: [opp], odRounds: [od], appeals: [ap] }), today).status.code).toBe("FINALLY_REVOKED");
  });

  it("appeal dismissed against rejection → appeal dismissed, patent maintained", () => {
    const od = { ...emptyOdRound(), outcome: "rejected" as const, decisionDate: "15.01.2025" };
    const ap = { ...emptyAppeal(), appellantRole: "opponent" as const, noticeDate: "10.03.2025", outcome: "dismissed" as const, decisionDate: "01.10.2026" };
    const r = buildManualResult(caseWith({ oppositions: [opp], odRounds: [od], appeals: [ap] }), today);
    expect(r.status.code).toBe("APPEAL_DISMISSED");
    expect(r.status.detail).toMatch(/maintained as granted/);
  });

  it("remitted → remitted; then new OD decision → classified from it", () => {
    const od1 = { ...emptyOdRound(), outcome: "revoked" as const, decisionDate: "15.01.2024" };
    const ap = { ...emptyAppeal(), noticeDate: "10.03.2024", outcome: "remitted" as const, decisionDate: "01.03.2026" };
    expect(buildManualResult(caseWith({ oppositions: [opp], odRounds: [od1], appeals: [ap] }), today).status.code).toBe(
      "REMITTED_TO_OPPOSITION_DIVISION",
    );
    const od2 = { ...emptyOdRound(), outcome: "maintained-amended" as const, decisionDate: "02.11.2026" };
    expect(buildManualResult(caseWith({ oppositions: [opp], odRounds: [od1, od2], appeals: [ap] }), today).status.code).toBe(
      "MAINTAINED_AS_AMENDED",
    );
  });

  it("future hearing is scheduled; past hearing not marked held is not 'held'", () => {
    const od = { ...emptyOdRound(), hearingDate: "10.03.2027" };
    const r = buildManualResult(caseWith({ oppositions: [opp], odRounds: [od] }), today);
    expect(r.timeline.find((e) => e.dateKind === "Date of hearing")?.scheduled).toBe(true);
    const past = buildManualResult(caseWith({ oppositions: [opp], odRounds: [{ ...od, hearingDate: "10.03.2026" }] }), today);
    expect(past.timeline.find((e) => e.dateKind === "Date of hearing")?.title).toBe("Oral Proceedings");
  });

  it("deadlines appear on the timeline as PIT calculations, chronologically", () => {
    const od = { ...emptyOdRound(), outcome: "revoked" as const, decisionDate: "20.11.2026" };
    const r = buildManualResult(caseWith({ oppositions: [opp], odRounds: [od] }), today);
    const dl = r.timeline.filter((e) => e.provenance === "pit-derived");
    expect(dl.map((e) => e.title)).toEqual(expect.arrayContaining(["Opposition Deadline", "Deadline: Notice of appeal and appeal fee"]));
    expect(dl.every((e) => e.source?.label === "PIT calculation")).toBe(true);
    const dates = r.timeline.map((e) => e.date);
    expect([...dates].sort()).toEqual(dates);
  });
});

describe("manual mode — opposition period and export", () => {
  it("opposition period is 'met' when an opposition was filed in time", () => {
    const o = { ...emptyOpposition(), opponent: "A", filingDate: "01.10.2024" };
    const { deadlines } = computeDeadlines(caseWith({ oppositions: [o] }), "2025-06-01");
    const op = deadlines.find((x) => x.id === "opposition-period")!;
    expect(op.state).toBe("met");
  });

  it("PNG export labels manual data as unverified", async () => {
    const { buildExportSvg } = await import("../../timeline/exportPng");
    const r = buildManualResult(caseWith({ grantDate: "01.06.2026" }), new Date("2026-11-30T12:00:00Z"));
    const { svg } = buildExportSvg(r, r.timeline, { background: "white", mode: "key" });
    expect(svg).toContain("manual entry by the user");
    expect(svg).toContain("Procedural status (from manual entry)");
    expect(svg).not.toContain("retrieved via EPO Open Patent Services");
  });

  it("invalid dates are ignored, never guessed", () => {
    const r = buildManualResult(caseWith({ grantDate: "31.02.2024" }), new Date("2026-11-30T12:00:00Z"));
    expect(r.patent.grantDate).toBeNull();
    expect(r.deadlines).toHaveLength(0);
    expect(r.status.code).toBe("UNKNOWN");
  });
});
