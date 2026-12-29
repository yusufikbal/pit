import { describe, expect, it } from "vitest";
import type { FamilyMember, PatentFamily } from "../../epo/familyParser";
import { buildLatinResult } from "../../latin/buildLatin";
import { GCC_ENTRIES, withGcc } from "../gcc";
import { ipdlDate, parseIpdl, registerPct, searchTerm, uaeCheckText, uaeStatus, withUaeRecords, type UaeRecord } from "../ipdl";

/** Rows as the register returned them on 29.12.2026. */
const ROW = {
  ApplicationNumber: "P6000555/2021", LegalStatus: "Registered & Published", ApplicationDate: "25-10-2019", FilingDate: "10-04-2021",
  PCTInternationalApplicationNumber: "PCT/EP2019/079214", PCTInternationalApplicationDate: "25-10-2019", RegistrationNumber: "9973",
  RegistrationDate: "17-02-2026", Title: "STABLE SEMAGLUTIDE COMPOSITIONS AND USES THEREOF", OwnerName: "نوفو نورديسك أيه/أس",
};
const body = (...rows: object[]) => ({ data: { PatnentDossierCardDetails: { List: rows } } });
const status = (s: string, registered: string | null = null) => uaeStatus({ status: s, registration: null, registered } as UaeRecord).code;

const wo = (docNumber: string, app: string, date: string): FamilyMember => ({
  familyId: "1",
  publication: { country: "WO", docNumber, kind: "A1", date: null },
  application: { country: app.slice(4, 6), docNumber: app, kind: "W", date },
  priorities: [],
  legal: [],
});

describe("UAE patent register", () => {
  it("reads numbers and dates in every spelling the register uses", () => {
    expect(registerPct("PCT/EP2019/079214")).toBe("EP2019-79214");
    expect(registerPct("pct/ep2024/086167")).toBe("EP2024-86167");
    expect(registerPct("PCT/EP03/050776")).toBe("EP2003-50776");
    expect(registerPct("none")).toBeNull();
    expect(ipdlDate("17-02-2026")).toBe("2026-02-17");
    expect(ipdlDate("01-01-1900")).toBeNull();
    expect(searchTerm("EP2019-79214")).toBe("79214");
    expect(searchTerm("EP2005-2618")).toBe("2005/002618");
  });

  it("keeps only the rows of the PCT asked for, and tells an empty answer from another shape", () => {
    const rows = parseIpdl(body(ROW, { ...ROW, ApplicationNumber: "P1/2020", PCTInternationalApplicationNumber: "PCT/US2018/079214" }), "EP2019-79214");
    expect(rows).toHaveLength(1);
    expect(rows![0]).toMatchObject({ application: "P6000555/2021", registration: "9973", filed: "2019-10-25", registered: "2026-02-17" });
    expect(parseIpdl(body(), "EP2019-79214")).toEqual([]);
    expect(parseIpdl({ data: {} }, "EP2019-79214")).toBeNull();
    expect(parseIpdl({ exception: { message: "The operation has timed out" } }, "EP2019-79214")).toBeNull();
  });

  it("maps the register's status texts", () => {
    expect(status("Registered & Published", "2026-02-17")).toBe("granted");
    expect(status("Registration Expired")).toBe("lapsed");
    expect(status("Registration Lapse By Annuity Nonpayment")).toBe("lapsed");
    expect(status("Withdrawn by examination fee nonpayment")).toBe("withdrawn");
    expect(status("Waiting For Completion In XX Round")).toBe("examination");
    expect(status("Something new")).toBe("undetermined");
  });

  it("shows a registered patent with its 20-year term in a search result", () => {
    const fam = { members: [wo("2020084126", "EP2019079214", "2019-10-25")] } as PatentFamily;
    const records = parseIpdl(body(ROW), "EP2019-79214")!;
    const out = withUaeRecords(fam, [{ pct: "EP2019-79214", asOf: "2026-12-29", records }]);
    expect(out.members).toHaveLength(2);
    // Never twice.
    expect(withUaeRecords(out, [{ pct: "EP2019-79214", asOf: "2026-12-29", records }]).members).toHaveLength(2);
    const r = buildLatinResult(out, "WO2020084126A1", { country: "WO", docNumber: "2020084126" }, new Date("2026-12-29"), "saudi");
    const ae = [...r.direct, ...r.related].find((a) => a.country === "AE")!;
    expect(ae.status.code).toBe("granted");
    expect(ae.termEnd).toBe("2039-10-25");
  });

  it("says what was checked", () => {
    const text = uaeCheckText({ checked: [{ pct: "EP2006-60855", asOf: "2026-12-29", found: 0 }], failed: ["EP2019-79214"] }, (d) => d);
    expect(text).toContain("no record for PCT/EP2006/060855");
    expect(text).toContain("not checked: PCT/EP2019/079214");
    expect(uaeCheckText(null, (d) => d)).toBeNull();
  });
});

describe("GCC patents", () => {
  it("adds a known GCC patent to its family, unverified, and ends it after 20 years", () => {
    const fam = { members: [wo("2010092124", "EP2010051735", "2010-02-11")] } as PatentFamily;
    const out = withGcc(fam);
    expect(out.members).toHaveLength(2);
    expect(withGcc(out).members).toHaveLength(2);
    const at = (now: string) => {
      const r = buildLatinResult(out, "WO2010092124A1", { country: "WO", docNumber: "2010092124" }, new Date(now), "saudi");
      return [...r.direct, ...r.related].find((a) => a.country === "GC")!;
    };
    expect(at("2026-12-29").status).toMatchObject({ code: "granted", verified: false });
    expect(at("2026-12-29").termEnd).toBe("2030-02-13");
    expect(at("2031-01-01").status.code).toBe("lapsed");
  });

  it("leaves other families alone", () => {
    const fam = { members: [wo("2020084126", "EP2019079214", "2019-10-25")] } as PatentFamily;
    expect(withGcc(fam)).toBe(fam);
    expect(new Set(GCC_ENTRIES.map((e) => e.pct)).size).toBe(GCC_ENTRIES.length);
  });
});
