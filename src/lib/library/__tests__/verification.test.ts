import { describe, expect, it } from "vitest";
import { verificationOf } from "../entry";

const f = (state: "date" | "ended" | "none" | "unknown", source: string) => ({ state, date: state === "date" ? "2030-01-01" : null, source });

describe("verification status of a value", () => {
  it("official sources", () => {
    expect(verificationOf(f("date", "Orange Book: NCE exclusivity"))).toBe("OFFICIAL");
    expect(verificationOf(f("date", "Health Canada Register of Innovative Drugs: data protection ends (Ozempic, NOC 04.01.2018)"))).toBe("OFFICIAL");
    expect(verificationOf(f("date", "Purple Book: reference product exclusivity of Eylea (BLA 125387) expires 18.05.2024"))).toBe("OFFICIAL");
    expect(verificationOf(f("ended", "CA 2601784 · molecule patent lapsed / expired 31.08.2020: not in force (EPO family, INPADOC event MKLA)"))).toBe("OFFICIAL");
  });
  it("calculated from official inputs", () => {
    expect(verificationOf(f("date", "EMA: Ozempic 08.02.2018 + 8 years"))).toBe("CALCULATED");
    expect(verificationOf(f("date", "BR PI0607762 (EPO family)"))).toBe("CALCULATED");
    expect(verificationOf(f("date", "Reference product exclusivity (BPCIA): date of first licensure of Humira (BLA 125057) 31.12.2002 + 12 years"))).toBe("CALCULATED");
  });
  it("estimates, conflicts, not applicable, unverified", () => {
    expect(verificationOf(f("date", "EP1863839: no Saudi Arabia or GCC member in the EPO data — would end at the latest 20.03.2026"))).toBe("ESTIMATED");
    expect(verificationOf(f("date", "CSP until 20.03.2028 — effect not confirmed"))).toBe("CONFLICTING");
    expect(verificationOf(f("none", "No regulatory data protection for human medicines (Law 10.603/2002)"))).toBe("NOT_APPLICABLE");
    expect(verificationOf(f("unknown", "At least 5 years from approval"))).toBe("UNVERIFIED");
    expect(verificationOf(f("ended", "Library: expired"))).toBe("LIBRARY_ONLY");
    expect(verificationOf(f("none", "The molecule patent's family has no member in Peru (EPO data)"))).toBe("NO_RECORD");
    expect(verificationOf(f("unknown", "UAE approval date: texts differ — requires manual review"))).toBe("REVIEW");
    expect(verificationOf(f("date", "Türkiye: X — earliest TİTCK licence found, may not be the originator's first + 6 years"))).toBe("ESTIMATED");
  });
});
