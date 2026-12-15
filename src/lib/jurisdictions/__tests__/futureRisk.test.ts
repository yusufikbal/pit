import { describe, expect, it } from "vitest";
import type { DrugRegionPatents } from "../../library/regions";
import { futureRisk } from "../futureRisk";

const fam = (over: Partial<DrugRegionPatents> = {}): DrugRegionPatents => ({
  ep: "EP4106724",
  us: [],
  canada: [],
  latin: [],
  pct: { wo: "WO2021144477", filingDate: "2021-02-17", priorityDate: "2020-02-17", deadline: null },
  epFiling: "2021-02-17",
  epGrant: null,
  spc: [],
  error: null,
  ...over,
});
const app = (country: string, code: string, relation: "direct" | "related" = "direct") =>
  ({
    country, countryName: country, applicationNumber: `${country} 1`, filingDate: "2021-02-17", publications: [], relation,
    status: { code, label: code, tone: "neutral", date: null, basis: "", verified: true }, flags: [], lastEvent: null, events: [],
    termEnd: "2041-02-17", termBasis: null, office: null, espacenetUrl: "",
  }) as never;

describe("future filing risk (brief §17–18, tests 22–28)", () => {
  it("test 23: an open PCT national phase is a future risk with the exact potential end", () => {
    // Priority 01.01.2025 → Brazil 30 months: 01.07.2027; Colombia 31 months: 01.08.2027.
    const f = fam({ pct: { wo: "WO2025000001", filingDate: "2025-12-20", priorityDate: "2025-01-01", deadline: null } });
    const r = futureRisk({ family: f, country: "BR", today: "2026-12-15" });
    expect(r.states).toContain("PCT_NATIONAL_PHASE_OPEN");
    expect(r.nextDeadline).toBe("2027-07-01");
    expect(r.potentialEnd).toEqual({ date: "2045-12-20", exact: true });
    expect(futureRisk({ family: f, country: "CO", today: "2026-12-15" }).nextDeadline).toBe("2027-08-01");
  });

  it("Brazil: deadline passed — reinstatement is a conditional exceptional window, not an extension (test 26)", () => {
    // Priority 10.01.2024 → BR 30 months 10.07.2026 (passed); Rule 49.6 reinstatement at most until 10.07.2027.
    const r = futureRisk({ family: fam({ pct: { wo: "WO2025000002", filingDate: "2025-01-10", priorityDate: "2024-01-10", deadline: null } }), country: "BR", today: "2026-12-15" });
    expect(r.states).toEqual(expect.arrayContaining(["ENTRY_WINDOW_CLOSED", "RESTORATION_POSSIBLE", "REPORTING_DELAY_POSSIBLE"]));
    expect(r.nextDeadline).toBe("2027-07-10");
  });

  it("Mexico: no Rule 49.6 reinstatement; a long-closed window with no record is 'no national record found', not 'no filing'", () => {
    const r = futureRisk({ family: fam(), country: "MX", today: "2026-12-15" });
    expect(r.states).toEqual(["ENTRY_WINDOW_CLOSED", "NO_NATIONAL_RECORD_FOUND"]);
    expect(r.states).not.toContain("RESTORATION_POSSIBLE");
  });

  it("test 27: Uruguay was not bound by the PCT on a 2021 filing — no PCT scenario", () => {
    const r = futureRisk({ family: fam(), country: "UY", today: "2026-12-15" });
    expect(r.states).toContain("NOT_APPLICABLE");
    expect(r.states).not.toContain("PCT_NATIONAL_PHASE_OPEN");
  });

  it("test 22: an open Paris priority year gives a direct-filing route, also in non-PCT Argentina (range, no exact date)", () => {
    const r = futureRisk({ family: fam({ pct: { wo: "WO2026000003", filingDate: "2026-05-01", priorityDate: "2026-05-01", deadline: null } }), country: "AR", today: "2026-12-15" });
    expect(r.states).toContain("PARIS_PRIORITY_WINDOW_OPEN");
    expect(r.nextDeadline).toBe("2027-05-01");
    expect(r.potentialEnd).toEqual({ date: "2047-05-01", exact: false });
  });

  it("test 24: a later EP grant does not reopen an expired PCT route", () => {
    const r = futureRisk({ family: fam({ epGrant: "2026-11-20" }), country: "CO", today: "2026-12-15" });
    expect(r.states).not.toContain("PCT_NATIONAL_PHASE_OPEN");
  });

  it("test 28: Türkiye — EP validation judged on its own; library validation confirms", () => {
    expect(futureRisk({ family: fam(), country: "TR", today: "2026-12-15", trValidity: "unknown" }).states).toContain("EP_VALIDATION_POSSIBLE");
    expect(futureRisk({ family: fam(), country: "TR", today: "2026-12-15", trValidity: "validated" }).states).toEqual(["NATIONAL_FILING_CONFIRMED"]);
    const granted = futureRisk({ family: fam({ epGrant: "2026-11-01" }), country: "TR", today: "2026-12-15", trValidity: "unknown" });
    expect(granted.states).toContain("EP_VALIDATION_POSSIBLE");
    expect(granted.nextDeadline).toBe("2027-02-01");
  });

  it("a pending national application may give divisionals; related members are not counted as direct", () => {
    const r = futureRisk({ family: fam({ latin: [app("BR", "published")] }), country: "BR", today: "2026-12-15" });
    expect(r.states).toEqual(["NATIONAL_FILING_CONFIRMED", "DIVISIONAL_POSSIBLE"]);
    const rel = futureRisk({ family: fam({ latin: [app("BR", "published", "related")] }), country: "BR", today: "2026-12-15" });
    expect(rel.states).not.toContain("NATIONAL_FILING_CONFIRMED");
    expect(rel.notes.join(" ")).toMatch(/Related family member/);
  });

  it("test 17 / 25: a failed family look-up is 'source unavailable', never a negative conclusion", () => {
    const r = futureRisk({ family: fam({ error: "Not retrieved." }), country: "BR", today: "2026-12-15" });
    expect(r.states).toEqual(["SOURCE_UNAVAILABLE"]);
  });
});
