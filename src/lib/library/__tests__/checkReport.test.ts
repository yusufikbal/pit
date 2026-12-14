import { describe, expect, it } from "vitest";
import { buildCheckWorkbook, checkTotals } from "../checkReport";
import type { RecordCheck } from "../check";
import { readXlsx } from "../xlsx";
import { columnName } from "../../xlsxWrite";

const results: RecordCheck[] = [
  {
    id: "b",
    title: "Betavir",
    row: 4,
    issues: [{ severity: "warning", region: "EU", field: "Data protection", library: "26.09.2026", official: "12.03.2026", message: "Differs <by> 198 days & more", source: "EMA" }],
    unchecked: [],
    at: "2026-12-14T10:00:00.000Z",
  },
  {
    id: "a",
    title: "Alphamab",
    row: 2,
    issues: [{ severity: "error", region: null, field: "EP4444444B1", library: "EP4444444B1", official: "Not found at the EPO", message: "Typo?", source: "EPO OPS" }],
    unchecked: ["EP1: Not retrieved."],
    at: "2026-12-13T10:00:00.000Z",
  },
  { id: "c", title: "Clean", row: 3, issues: [], unchecked: [], at: "2026-12-14T11:00:00.000Z" },
];

describe("library check report", () => {
  it("counts errors, items to check and medicines", () => {
    expect(checkTotals(results)).toEqual({ checked: 3, errors: 1, warnings: 1, medicinesWithIssues: 2, notFullyChecked: 1, lastRun: "2026-12-14T11:00:00.000Z" });
  });

  it("writes a workbook Excel can read: issues sorted by Excel row, text escaped", () => {
    const bytes = buildCheckWorkbook(results, { libraryFile: "lib.xlsx", libraryUpdatedAt: "2026-12-01T00:00:00Z", libraryRecords: 5, generatedAt: "2026-12-14T12:00:00Z" });
    const { sheetName, rows } = readXlsx(bytes);
    expect(sheetName).toBe("Issues");
    expect(rows[0][0]).toBe("Medicine");
    expect(rows[1].slice(0, 3)).toEqual(["Alphamab", 2, "Error"]);
    expect(rows[2][0]).toBe("Betavir");
    expect(rows[2][7]).toBe("Differs <by> 198 days & more");
    expect(rows).toHaveLength(3);
  });

  it("column names", () => {
    expect([0, 25, 26, 27, 701, 702].map(columnName)).toEqual(["A", "Z", "AA", "AB", "ZZ", "AAA"]);
  });
});
