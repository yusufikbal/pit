import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseFamilyXml } from "../familyParser";
import { nationalStatus } from "../nationalStatus";

const fam = parseFamilyXml(readFileSync(join(__dirname, "../__fixtures__/family-legal-ep2400812.xml"), "utf8"));
const ep = fam.members.find((m) => m.publication.country === "EP")!.publication.docNumber!;

describe("national status of an EP patent from INPADOC", () => {
  it("TR: lapse reported by the national office (PG25)", () => {
    const s = nationalStatus(fam, ep, "TR", "2019-01-01");
    expect(s.state).toBe("lapsed");
    expect(s.date).toBe("2019-11-27");
    expect(s.basis).toContain("translation not filed or fee not paid");
  });
  it("DE: annual fee paid (PGFP) → in force", () => {
    const s = nationalStatus(fam, ep, "DE", "2019-01-01");
    expect(s.state).toBe("in-force");
    expect(s.feeYear).toBe(16);
  });
  it("a country with no event: no report", () => {
    expect(nationalStatus(fam, ep, "XX", "2019-01-01").state).toBe("no-report");
  });
});
