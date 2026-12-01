import { describe, expect, it } from "vitest";
import { getFictionalDemos } from "../../demo/fictional";
import { normalizePatentNumber } from "../../patentNumber";
import { buildPatentResult } from "../buildResult";

const NOW = new Date("2026-11-30T12:00:00Z");
const run = (n: string) => {
  const s = getFictionalDemos(NOW)[n];
  return buildPatentResult(s.raw, normalizePatentNumber(n), { query: n, dataSource: "demo", constituents: [], now: NOW });
};

describe("end-to-end scenarios (fictional demo data)", () => {
  it.each([
    ["EP9000001", "NO_OPPOSITION_FILED"],
    ["EP9000002", "OPPOSITION_PENDING"],
    ["EP9000003", "APPEAL_PENDING"],
    ["EP9000004", "FINALLY_REVOKED"],
    ["EP9000005", "REMITTED_TO_OPPOSITION_DIVISION"],
    ["EP9000006", "OPPOSITION_PERIOD_OPEN"],
    ["EP9000007", "MAINTAINED_AS_AMENDED"],
  ])("%s → %s", (n, code) => {
    const r = run(n);
    expect(r.status.code).toBe(code);
    expect(r.dataSource).toBe("demo");
  });

  it("scheduled hearing is shown as scheduled, never as held", () => {
    const r = run("EP9000002");
    const hearing = r.timeline.find((e) => e.dateKind === "Date of hearing");
    expect(hearing?.scheduled).toBe(true);
    expect(hearing?.type).toBe("ORAL_PROCEEDINGS_SCHEDULED");
    expect(r.oppositions?.oralProceedings[0].state).toBe("scheduled");
    // the summons is dated by dispatch, not as the hearing
    const summons = r.timeline.find((e) => e.title.startsWith("Summons"));
    expect(summons?.dateKind).toBe("Date of dispatch");
  });

  it("past hearing with minutes → held", () => {
    const r = run("EP9000003");
    expect(r.oppositions?.oralProceedings[0].state).toBe("held");
  });

  it("OD revocation under pending appeal is not coloured as final", () => {
    const r = run("EP9000003");
    expect(r.timeline.some((e) => e.tone === "negative")).toBe(false);
  });

  it("opposition deadline is marked as PIT-derived", () => {
    const r = run("EP9000006");
    const d = r.timeline.find((e) => e.type === "OPPOSITION_DEADLINE");
    expect(d?.provenance).toBe("pit-derived");
    expect(d?.scheduled).toBe(true);
  });

  it("timeline is chronological", () => {
    for (const n of ["EP9000002", "EP9000003", "EP9000004", "EP9000005", "EP9000007"]) {
      const dates = run(n).timeline.map((e) => e.date);
      expect([...dates].sort()).toEqual(dates);
    }
  });
});

describe("hearing dates in live OPS format", () => {
  it("'Date of oral proceedings' with a generic date type is a hearing; a dispatch date is not", async () => {
    const { classifyRecord } = await import("../recordClassifier");
    expect(classifyRecord({ text: "Date of oral proceedings", phase: "opposition", dateType: "DATE_OF_REQUEST" })?.isHearingDate).toBe(true);
    expect(classifyRecord({ text: "Date of oral proceedings", phase: "appeal-in-opposition", dateType: "RESULT_DATE" })).toMatchObject({ phase: "appeal", isHearingDate: true });
    expect(classifyRecord({ text: "Date of oral proceedings", phase: "opposition", dateType: "DATE_OF_DISPATCH" })?.isHearingDate).toBe(false);
    expect(classifyRecord({ text: "Summons to oral proceedings", phase: "opposition", dateType: "DATE_OF_REQUEST" })?.isHearingDate).toBe(false);
  });
});
