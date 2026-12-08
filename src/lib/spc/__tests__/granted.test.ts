import { describe, expect, it } from "vitest";
import { grantedSpcs, spcStep, type SpcEvent } from "../fromLegal";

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

  it("counts a country only with a recorded grant", () => {
    const list = grantedSpcs([
      ev("NL", "SPCF", "2019-10-01", "SPC REQUEST FILED"),
      ev("NL", "SPCG", "2020-06-01", "SPC GRANTED", ["NL ... Free Format Text PRODUCT NAME: DOLUTEGRAVIR/LAMIVUDINE; REGISTRATION NO/DATE: EU/1/19/1370 20190703"]),
      ev("BE", "SPCF", "2019-10-02", "SPC REQUEST FILED"),
      ev("FR", "X", "2019-10-03", "SPC APPLICATION REJECTED"),
      ev("DK", "CTFG", "2020-02-01", "SPC GRANTED"),
      ev("DK", "CTFE", "2024-02-01", "SPC EXPIRED"),
    ]);
    expect(list.map((c) => [c.country, c.state])).toEqual([
      ["DK", "ended"],
      ["NL", "granted"],
    ]);
    expect(list[1]).toMatchObject({ grantedOn: "2020-06-01", product: "DOLUTEGRAVIR/LAMIVUDINE" });
  });
});
