import { describe, expect, it } from "vitest";
import { formatDate, inferDayMonthOrder, isIsoDate, parseNumericDate } from "../dates";

describe("calendar dates (case 10)", () => {
  it("reads day-first and month-first dates; a part above 12 decides", () => {
    expect(parseNumericDate("20.03.2026")).toBe("2026-03-20");
    expect(parseNumericDate("03/20/2026")).toBe("2026-03-20");
    expect(parseNumericDate("03/04/2026", "mdy")).toBe("2026-03-04");
    expect(parseNumericDate("03/04/2026", "dmy")).toBe("2026-04-03");
    expect(parseNumericDate("2026-03-20T00:00:00Z")).toBe("2026-03-20");
  });
  it("rejects impossible dates instead of shifting them", () => {
    expect(parseNumericDate("31.02.2026")).toBeNull();
    expect(parseNumericDate("2026-20-03")).toBeNull();
    expect(isIsoDate("2026-20-03")).toBe(false);
    expect(formatDate("2026-20-03")).toBe("Invalid date (2026-20-03)");
    expect(formatDate("2026-03-20")).toBe("20.03.2026");
  });
  it("infers a column's order from its unambiguous values", () => {
    expect(inferDayMonthOrder(["03/20/2026", "01/02/2026"])).toBe("mdy");
    expect(inferDayMonthOrder(["20/03/2026", "01/02/2026"])).toBe("dmy");
    expect(inferDayMonthOrder(["01/02/2026"])).toBe("dmy");
  });
});

describe("Brazilian patent numbers (brief §10)", async () => {
  const { normalizeAnyNumber, looksLikePatentNumber } = await import("../patentNumber");
  it.each([
    ["PI 0607762-5", "BRPI0607762", "BR PI 0607762-5"],
    ["PI0607762", "BRPI0607762", "BR PI 0607762"],
    ["BRPI0607762", "BRPI0607762", "BR PI 0607762"],
    ["BRPI0607762B1", "BRPI0607762", "BR PI 0607762 B1"],
    ["BR 11 2022 013795", "BR112022013795", "BR112022013795"],
    ["BR112022013795A2", "BR112022013795", "BR112022013795A2"],
  ])("%s → %s", (input, epodoc, display) => {
    const n = normalizeAnyNumber(input);
    expect(n.country).toBe("BR");
    expect(n.epodoc).toBe(epodoc);
    expect(n.display).toBe(display);
  });
  it("is recognised as a patent number by the search box", () => {
    expect(looksLikePatentNumber("PI 0607762-5")).toBe(true);
  });
});
