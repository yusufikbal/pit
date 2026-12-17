import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildLibrary } from "../build";
import { checksFromInput, recordFromInput } from "../recordInput";

const SAMPLE = new Uint8Array(readFileSync(path.join(__dirname, "../__fixtures__/library-sample.xlsx")));

describe("records of a file checked without publishing", () => {
  it("survive the round trip through the browser unchanged (patent source lines aside)", () => {
    const lib = buildLibrary(SAMPLE, { fileName: "sample.xlsx", user: "t" }, null).library!;
    for (const r of lib.records) {
      const back = recordFromInput(JSON.parse(JSON.stringify(r)))!;
      const patents = r.patents.map((p) => {
        const copy = { ...p };
        delete copy.lines;
        return copy;
      });
      expect(back).toEqual({ ...r, patents });
    }
  });

  it("rejects or bounds what PIT's reader cannot have produced", () => {
    expect(recordFromInput(null)).toBeNull();
    expect(recordFromInput({ title: "X", ingredients: [] })).toBeNull();
    const r = recordFromInput({ title: "X", ingredients: ["a"], patents: [{ ep: "javascript:1" }, { ep: "EP1234567B1" }], tr: { molecule: { kind: "date", date: "not a date" } } })!;
    expect(r.patents.map((p) => p.ep)).toEqual(["EP1234567B1"]);
    expect(r.tr.molecule.date).toBeNull();
  });

  it("check results sent back to be e-mailed: shape checked, sizes bounded", () => {
    const ok = checksFromInput([{ id: "a", title: "Leuprolid", row: 89, at: "2026-12-17T10:00:00.000Z", unchecked: [], issues: [{ severity: "error", region: "EU", field: "Data protection", library: "24.05.2030", official: "Expired", message: "m", source: "EMA EPAR" }] }])!;
    expect(ok[0].issues[0]).toMatchObject({ severity: "error", region: "EU", library: "24.05.2030" });
    expect(checksFromInput("x")).toBeNull();
    expect(checksFromInput([{ title: "" }])).toBeNull();
    const odd = checksFromInput([{ title: "X", issues: [{ severity: "<b>", region: "US", message: "a".repeat(5000) }] }])!;
    expect(odd[0].issues[0]).toMatchObject({ severity: "warning", region: null });
    expect(odd[0].issues[0].message).toHaveLength(800);
  });
});
