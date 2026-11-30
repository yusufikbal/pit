import { describe, expect, it } from "vitest";
import { addMonths, formatDate, parseEpoDate } from "../dates";
import { InvalidPatentNumberError, normalizePatentNumber } from "../patentNumber";
import { classifyAppealResult, formatAppealNumber } from "../services/recordClassifier";

describe("normalizePatentNumber", () => {
  it.each([
    ["EP3689365B1", "EP3689365B1"],
    ["EP3689365", "EP3689365"],
    ["EP 3689365 B1", "EP3689365B1"],
    ["ep3689365b1", "EP3689365B1"],
    ["EP 3.689.365 B1", "EP3689365B1"],
    ["3689365", "EP3689365"],
    ["EP123456A1", "EP0123456A1"],
  ])("%s → %s", (input, display) => {
    const n = normalizePatentNumber(input);
    expect(n.display).toBe(display);
    expect(n.epodoc).toBe(display.replace(/[AB]\d$/, ""));
  });

  it.each(["", "US1234567", "EP12", "EP3689365X1", "EP3689365C1", "hello"])("rejects %s", (input) => {
    expect(() => normalizePatentNumber(input)).toThrow(InvalidPatentNumberError);
  });
});

describe("dates", () => {
  it("parses EPO dates and formats DD.MM.YYYY", () => {
    expect(parseEpoDate("20200805")).toBe("2020-08-05");
    expect(parseEpoDate("20200231")).toBeNull();
    expect(formatDate("2020-08-05")).toBe("05.08.2020");
    expect(formatDate(null)).toBe("Not available");
  });
  it("adds months per Rule 131(4) EPC", () => {
    expect(addMonths("2021-05-31", 9)).toBe("2022-02-28");
    expect(addMonths("2015-02-11", 9)).toBe("2015-11-11");
  });
});

describe("appeal helpers", () => {
  it("formats appeal numbers", () => {
    expect(formatAppealNumber("T0844/18-3308")).toEqual({ caseNumber: "T 844/18", board: "3.3.08" });
  });
  it("classifies appeal results", () => {
    expect(classifyAppealResult("APPEAL OF PROPRIETOR REJECTED")).toBe("dismissed");
    expect(classifyAppealResult("DECISION SET ASIDE - REMITTAL TO THE FIRST INSTANCE")).toBe("remitted");
    expect(classifyAppealResult("SOMETHING NEW")).toBe("unknown");
    expect(classifyAppealResult(null)).toBe("unknown");
  });
});
