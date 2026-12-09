import { describe, expect, it } from "vitest";
import { normalizeAnyNumber } from "../patentNumber";

describe("normalizeAnyNumber", () => {
  it.each([
    ["EP 3689365 B1", "EP3689365", "EP3689365B1"],
    ["3689365", "EP3689365", "EP3689365"],
    ["WO2010068253A1", "WO2010068253", "WO2010068253A1"],
    ["WO 2010/068253", "WO2010068253", "WO2010068253"],
    ["wo03/12345", "WO2003012345", "WO2003012345"],
    ["US 8,129,385 B2", "US8129385", "US8129385B2"],
    ["CA2926129C", "CA2926129", "CA2926129C"],
    ["BR112015018252", "BR112015018252", "BR112015018252"],
  ])("%s", (input, epodoc, display) => {
    const n = normalizeAnyNumber(input);
    expect(n.epodoc).toBe(epodoc);
    expect(n.display).toBe(display);
  });

  it("rejects text", () => {
    expect(() => normalizeAnyNumber("hello")).toThrow();
  });
});

describe("looksLikePatentNumber", async () => {
  const { looksLikePatentNumber } = await import("../patentNumber");
  it.each([
    ["EP2922553", true],
    ["WO 2010/068253", true],
    ["US 8,129,385 B2", true],
    ["CA2926129", true],
    ["3689365", true],
    ["dolutegravir", false],
    ["Dolutegravir + Lamivudine", false],
    ["L-Acetylleucine", false],
    ["ad26.COV2.S", false],
    ["Vitamin B12", false],
  ])("%s → %s", (v, expected) => {
    expect(looksLikePatentNumber(v)).toBe(expected);
  });
});
