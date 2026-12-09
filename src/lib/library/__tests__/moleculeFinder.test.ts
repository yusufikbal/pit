import { describe, expect, it } from "vitest";
import { pickMolecule } from "../moleculeFinder";
import type { LibraryRecord, ProtectionValue } from "../model";

const date = (d: string): ProtectionValue => ({ kind: "date", date: d, note: null, marked: false, raw: d });
const rec = (tr: string | null, eu: string | null): LibraryRecord =>
  ({
    title: "X",
    ingredients: ["x"],
    tr: { molecule: tr ? date(tr) : { kind: "empty", date: null, note: null, marked: false, raw: "" }, dataProtection: date("2020-01-01") },
    eu: { molecule: eu ? date(eu) : { kind: "empty", date: null, note: null, marked: false, raw: "" }, dataProtection: date("2020-01-01") },
    patents: [],
  }) as unknown as LibraryRecord;

describe("molecule patent finder", () => {
  const cands = [
    { ep: "EP1111111", filingDate: "2011-01-24", via: "Orange Book substance patent US 1" },
    { ep: "EP2222222", filingDate: "2014-06-01", via: "Orange Book substance patent US 2" },
  ];

  it("takes the EP whose term is the library's TR date and fits the EU date (SPC)", () => {
    const f = pickMolecule(rec("2031-01-24", "2034-07-01"), cands);
    expect(f).toMatchObject({ ep: "EP1111111", confidence: "high", termEnd: "2031-01-24" });
    expect(f.check).toContain("term = library TR date");
    expect(f.check).toContain("SPC");
  });

  it("an EU date within the SPC period alone is a medium match", () => {
    expect(pickMolecule(rec(null, "2035-01-01"), cands)).toMatchObject({ ep: "EP1111111", confidence: "medium" });
  });

  it("reports when nothing matches", () => {
    expect(pickMolecule(rec("2040-01-01", null), cands)).toMatchObject({ ep: null, confidence: "none" });
    expect(pickMolecule(rec("2040-01-01", null), [])).toMatchObject({ check: "No candidate found" });
  });
});
