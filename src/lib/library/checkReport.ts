/**
 * The library check as an Excel workbook (download and e-mail attachment):
 *  "Issues"   one row per difference, errors in red, items to check in orange;
 *  "Medicines" one row per medicine with differences or parts not checked;
 *  "About"    library version, when the report was made, totals, the rules.
 */
import { formatDate, formatDateTime } from "../dates";
import { writeXlsx, type XlsxCell } from "../xlsxWrite";
import type { RecordCheck } from "./check";

export interface ReportInfo {
  libraryFile: string | null;
  libraryUpdatedAt: string | null;
  /** Medicines in the library (checked or not). */
  libraryRecords: number;
  generatedAt: string;
}

export interface CheckTotals {
  checked: number;
  errors: number;
  warnings: number;
  medicinesWithIssues: number;
  notFullyChecked: number;
  lastRun: string | null;
}

export function checkTotals(results: RecordCheck[]): CheckTotals {
  const all = results.flatMap((x) => x.issues);
  const errors = all.filter((i) => i.severity === "error").length;
  return {
    checked: results.length,
    errors,
    warnings: all.length - errors,
    medicinesWithIssues: results.filter((x) => x.issues.length).length,
    notFullyChecked: results.filter((x) => x.unchecked.length).length,
    lastRun: results.reduce<string | null>((m, x) => (!m || x.at > m ? x.at : m), null),
  };
}

const SEVERITY = { error: "Error", warning: "Check" } as const;
const byRow = (a: RecordCheck, b: RecordCheck) => a.row - b.row || a.title.localeCompare(b.title);

export function checkReportFileName(at: string): string {
  return `PIT-library-check-${at.slice(0, 10)}.xlsx`;
}

export function buildCheckWorkbook(results: RecordCheck[], info: ReportInfo): Uint8Array {
  const sorted = [...results].sort(byRow);
  const issues: XlsxCell[][] = [];
  const styles: number[] = [];
  for (const x of sorted)
    for (const i of x.issues) {
      issues.push([x.title, x.row, SEVERITY[i.severity], i.region ?? "", i.field, i.library, i.official, i.message, i.source, formatDate(x.at.slice(0, 10))]);
      styles.push(i.severity === "error" ? 2 : 3);
    }
  const medicines = sorted
    .filter((x) => x.issues.length || x.unchecked.length)
    .map((x): XlsxCell[] => [
      x.title,
      x.row,
      x.issues.filter((i) => i.severity === "error").length,
      x.issues.filter((i) => i.severity === "warning").length,
      x.unchecked.join("; "),
      formatDate(x.at.slice(0, 10)),
    ]);
  const t = checkTotals(results);
  const about: XlsxCell[][] = [
    ["Library file", info.libraryFile ?? ""],
    ["Library version", info.libraryUpdatedAt ? formatDateTime(info.libraryUpdatedAt) : ""],
    ["Report made", formatDateTime(info.generatedAt)],
    ["Last check run", t.lastRun ? formatDateTime(t.lastRun) : ""],
    ["Medicines checked", `${t.checked} of ${info.libraryRecords}`],
    ["Errors", t.errors],
    ["To check", t.warnings],
    ["Medicines with differences", t.medicinesWithIssues],
    ["Medicines not fully checked", t.notFullyChecked],
    ["", ""],
    ["Error", "The official data rules the library value out."],
    ["Check", "The library value is unlikely; worth a look."],
    ["Patent term", "EP filing date + 20 years (EPO patent families). Türkiye has no SPC."],
    ["SPC", "Ends at most first EU authorisation + 15 years and term + 5 years (+ 6 months paediatric)."],
    ["EU data protection", "8 years from the first EU authorisation (EMA or MRI); orphan medicine 10 years."],
    ["Dates", "Compared exactly: a difference of one day is reported."],
    ["", "PIT calculation from public sources. Not legal advice."],
  ];
  return writeXlsx([
    {
      name: "Issues",
      columns: [
        { header: "Medicine", width: 30 },
        { header: "Excel row", width: 10 },
        { header: "Severity", width: 10 },
        { header: "Region", width: 8 },
        { header: "Field", width: 20 },
        { header: "Library", width: 28 },
        { header: "Official data", width: 46 },
        { header: "Problem", width: 60 },
        { header: "Source", width: 32 },
        { header: "Checked on", width: 12 },
      ],
      rows: issues,
      rowStyles: styles,
    },
    {
      name: "Medicines",
      columns: [
        { header: "Medicine", width: 34 },
        { header: "Excel row", width: 10 },
        { header: "Errors", width: 9 },
        { header: "To check", width: 10 },
        { header: "Not checked", width: 60 },
        { header: "Checked on", width: 12 },
      ],
      rows: medicines,
    },
    { name: "About", columns: [{ header: "PIT library check", width: 30 }, { header: "", width: 90 }], rows: about },
  ]);
}
