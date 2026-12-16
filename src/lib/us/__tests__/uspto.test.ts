import { describe, expect, it } from "vitest";
import { parseUsStatus, usptoSerial } from "../uspto";
import { genericEntry } from "../../library/entry";

// Test-only answer in the documented file wrapper shape (not production data).
const answer = (status: string, extra: Record<string, unknown> = {}) => ({
  patentFileWrapperDataBag: [
    {
      applicationMetaData: { applicationStatusDescriptionText: status, filingDate: "2026-07-10", patentNumber: extra.patentNumber ?? null, grantDate: null },
      patentTermAdjustmentData: { adjustmentTotalQuantity: extra.pta ?? 0 },
      parentContinuityBag: [
        { parentApplicationNumberText: "62812345", parentApplicationFilingDate: "2019-03-01", claimParentageTypeCode: "PRO" },
        { parentApplicationNumberText: "16774666", parentApplicationFilingDate: "2020-01-28", claimParentageTypeCode: "CON" },
      ],
    },
  ],
});

describe("USPTO file wrapper", () => {
  it("serial numbers from DOCDB application numbers", () => {
    expect(usptoSerial("US 202016774666")).toBe("16774666");
    expect(usptoSerial("16774666")).toBe("16774666");
    expect(usptoSerial("US 2020")).toBeNull();
  });
  it("continuation: term from the earliest non-provisional parent + PTA", () => {
    const s = parseUsStatus("US 202618765432", answer("Patented Case", { patentNumber: "12000000", pta: 30 }));
    expect(s).toMatchObject({ patentNumber: "12000000", earliestParent: "16774666", termEnd: "2040-02-27", abandoned: false, missing: [] });
  });
  it("abandoned; and a schema mismatch is reported, never guessed", () => {
    expect(parseUsStatus("x", answer("Abandoned -- Failure to Respond to an Office Action")).abandoned).toBe(true);
    expect(parseUsStatus("x", { something: 1 }).missing.length).toBeGreaterThan(0);
  });
  it("in the US row: abandoned applications leave the list, granted ones are confirmed", () => {
    const app = (num: string) =>
      ({ country: "US", countryName: "United States", applicationNumber: num, filingDate: "2026-07-10", publications: [], relation: "related", status: { code: "undetermined", label: "?", tone: "neutral", date: null, basis: "", verified: true }, flags: [], lastEvent: null, events: [], termEnd: "2046-07-10", termBasis: null, office: null, espacenetUrl: "" }) as never;
    const record = { id: "x", title: "X", ingredients: ["Semaglutide"], aliases: [], tr: { molecule: { kind: "empty", date: null, note: null, marked: false, raw: "" }, dataProtection: { kind: "empty", date: null, note: null, marked: false, raw: "" } }, eu: { molecule: { kind: "empty", date: null, note: null, marked: false, raw: "" }, dataProtection: { kind: "empty", date: null, note: null, marked: false, raw: "" } }, earliestLaunch: { kind: "empty", date: null, note: null, marked: false, raw: "" }, patents: [{ ep: "EP4106724B1", tr: null, wo: null, tr_validity: "unknown", expiry: { text: "2041", year: 2041, date: null, tr: null, eu: null, spc: false }, flag: null, subject: "Formulation", line: "" }], remarks: [], notes: "", reportTypes: [], reportDate: null, row: 2 } as never;
    const family = [{ ep: "EP4106724B1", us: [app("US 202618765432"), app("US 202619737384")], canada: [], latin: [], pct: null, epFiling: null, spc: [], error: null }] as never;
    const us = { updated: null, products: [{ brand: "X", application: "NDA 1", holder: null, approval: null, forms: [], marketing: [], patents: [], exclusivities: [] }], patents: [], exclusivities: [] };
    const usStatus = {
      "US 202618765432": parseUsStatus("US 202618765432", answer("Patented Case", { patentNumber: "12000000", pta: 30 })),
      "US 202619737384": parseUsStatus("US 202619737384", answer("Abandoned -- Failure to Respond")),
    };
    const row = genericEntry({ record, today: "2026-12-16", regions: ["US"], family, us, usStatus }).find((r) => r.key === "US")!;
    expect(row.blockers.map((b) => [b.id, b.status, b.end])).toEqual([["US 202618765432", "in-force", "2040-02-27"]]);
    expect(row.cleared[0]).toContain("US 202619737384");
  });
});
