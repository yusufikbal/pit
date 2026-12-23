import { describe, expect, it } from "vitest";
import { countedSpcs, firstAuthorisation, grantedSpcs, spcEnd, spcEvents, spcStep, type SpcEvent } from "../fromLegal";

const ev = (country: string, code: string, date: string, description: string, text: string[] = []): SpcEvent => ({
  country,
  publication: "EP1234567B1",
  code,
  date,
  description,
  text,
});

describe("SPC grants", () => {
  it("reads the step from the code, else from the description", () => {
    expect(spcStep({ code: "SPCF", description: "SPC: REQUEST FILED" })).toBe("filed");
    expect(spcStep({ code: "SPCG", description: "SUPPLEMENTARY PROTECTION CERTIFICATE" })).toBe("granted");
    expect(spcStep({ code: "CTFG", description: null })).toBe("granted");
    expect(spcStep({ code: "R081", description: "GRANT OF A SUPPLEMENTARY PROTECTION CERTIFICATE" })).toBe("granted");
    expect(spcStep({ code: "X1", description: "APPLICATION FOR GRANT OF A SUPPLEMENTARY PROTECTION CERTIFICATE" })).toBe("filed");
    expect(spcStep({ code: "X2", description: "SPC APPLICATION REFUSED" })).toBe("refused");
    expect(spcStep({ code: "X3", description: "SUPPLEMENTARY PROTECTION CERTIFICATE LAPSED" })).toBe("ended");
  });

  it("granted, pending (application only, counted as granted) and ended; refused left out", () => {
    const list = grantedSpcs([
      ev("NL", "SPCF", "2019-10-01", "SPC REQUEST FILED"),
      ev("NL", "SPCG", "2020-06-01", "SPC GRANTED", ["NL ... Free Format Text PRODUCT NAME: DOLUTEGRAVIR/LAMIVUDINE; REGISTRATION NO/DATE: EU/1/19/1370 20190703"]),
      ev("BE", "SPCF", "2019-10-02", "SPC REQUEST FILED"),
      ev("FR", "X", "2019-10-03", "SPC APPLICATION REJECTED"),
      ev("DK", "CTFG", "2020-02-01", "SPC GRANTED"),
      ev("DK", "CTFE", "2024-02-01", "SPC EXPIRED"),
    ]);
    expect(list.map((c) => [c.country, c.state])).toEqual([
      ["BE", "pending"],
      ["DK", "ended"],
      ["NL", "granted"],
    ]);
    expect(list[2]).toMatchObject({ grantedOn: "2020-06-01", product: "DOLUTEGRAVIR/LAMIVUDINE" });
    expect(list[0]).toMatchObject({ filedOn: "2019-10-02" });
  });

  it("an application counts as granted; SPC end per Regulation 469/2009", () => {
    const list = grantedSpcs([ev("FR", "SPCF", "2024-05-01", "SPC REQUEST FILED"), ev("IT", "SPCF", "2024-05-02", "SPC REQUEST FILED"), ev("IT", "X", "2025-01-01", "SPC APPLICATION WITHDRAWN")]);
    expect(list.map((c) => [c.country, c.state])).toEqual([["FR", "pending"]]);
    expect(countedSpcs(list)).toMatchObject({ countries: ["FR"], pendingOnly: true, text: "SPC applied for in FR (counted as granted)" });
    // Etrasimod-like: term 22.07.2029, first EU authorisation 16.02.2024 → term + 5 years.
    expect(spcEnd("2009-07-22", "2024-02-16")).toBe("2034-07-22");
  });

  it("national SPC events carried by an EP: country and step from the inner event", () => {
    const reg = (country: string, code: string, description: string, date: string, text: string) => ({
      code: "REG", description: "REFERENCE TO A NATIONAL CODE", date, country: "EP", influence: null,
      text: [`EP 14781946A ${date}REG REFERENCE TO A NATIONAL CODE Free Format Text ${text}`],
      ref: { country, code, description },
    });
    const events = spcEvents({
      members: [{
        familyId: null, publication: { country: "EP", docNumber: "3043773", kind: "B1", date: "2021-06-30" }, application: null, priorities: [],
        legal: [
          reg("SK", "SPCF", "FILING OF AN SPC", "2022-02-23", "PRODUCT NAME: X; FIRST REGISTRATION: AT 140638 20210419"),
          reg("SK", "SPCM", "CHANGE OF VALIDITY TERM OF AN SPC AS AMENDED BY ART. 17 (2) OF EC REG. NO. 1610/96", "2024-08-14", ""),
          reg("DK", "CTFF", "APPLICATION FOR SUPPLEMENTARY PROTECTION CERTIFICATE (SPC) FILED", "2021-12-20", "PRODUCT NAME: X; FIRST REG. NO/DATE: AT 140638 20210426"),
          reg("SE", "SPCF", "APPLICATION FOR SUPPLEMENTARY PROTECTION CERTIFICATE FILED", "2021-11-16", "PRODUCT NAME: X; FIRST REG.: AT APPROVAL NR 140638 20210426"),
          reg("SE", "TRGR", "TRANSLATION GRANTED", "2021-07-01", ""),
        ],
      }],
    } as unknown as Parameters<typeof spcEvents>[0]);
    // The term of a certificate can only be changed once it is granted.
    expect(grantedSpcs(events).map((c) => [c.country, c.state])).toEqual([["DK", "pending"], ["SE", "pending"], ["SK", "granted"]]);
    expect(firstAuthorisation(events)).toBe("2021-04-26");
  });
});
