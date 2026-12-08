import { readFileSync, writeFileSync } from "node:fs";
import { it } from "vitest";
import { readXlsx } from "./lib/library/xlsx";
import { parseLibraryRows } from "./lib/library/parse";
const SP = "/tmp/claude-0/-home-user-pit/9ff72bdf-2db6-5b02-8750-6f3f43cc510e/scratchpad";
it("real file", () => {
  const { rows } = readXlsx(new Uint8Array(readFileSync(`${SP}/lib/lib.xlsx`)));
  const r = parseLibraryRows(rows);
  const pats = r.records.flatMap((x) => x.patents.map((p) => ({ ...p, title: x.title })));
  const count = (f: (p: (typeof pats)[0]) => string) => pats.reduce<Record<string, number>>((a, p) => ((a[f(p)] = (a[f(p)] ?? 0) + 1), a), {});
  writeFileSync(`${SP}/parse-report.json`, JSON.stringify({ records: r.records.length, patents: pats.length, validity: count((p) => p.tr_validity), flags: count((p) => String(p.flag)), noYear: pats.filter((p) => !p.expiry.year && !p.flag).length, noSubject: pats.filter((p) => !p.subject).length, remarks: r.records.reduce((a, x) => a + x.remarks.length, 0) }, null, 1));
  writeFileSync(`${SP}/parse-patents.json`, JSON.stringify(pats, null, 1));
  writeFileSync(`${SP}/parse-records.json`, JSON.stringify(r.records, null, 1));
});
