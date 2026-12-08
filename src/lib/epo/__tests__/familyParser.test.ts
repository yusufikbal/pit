import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FamilyParseError, isLatin, parseFamilyXml } from "../familyParser";

const fx = (f: string) => readFileSync(path.join(__dirname, "../__fixtures__", f), "utf8");

describe("parseFamilyXml (real OPS family + legal response)", () => {
  it("EP2400812: members with publication, application and INPADOC legal events", () => {
    const fam = parseFamilyXml(fx("family-legal-ep2400812.xml"));
    expect(fam.legalRequested).toBe(true);
    expect(fam.members.length).toBeGreaterThan(0);
    const ep = fam.members[0];
    expect(ep.publication).toEqual({ country: "EP", docNumber: "2400812", kind: "A1", date: "2011-12-28" });
    expect(ep.application).toMatchObject({ country: "EP", docNumber: "10167109", date: "2010-06-24" });
    expect(ep.legal[0]).toMatchObject({ code: "AK", description: "DESIGNATED CONTRACTING STATES", date: "2011-12-28", influence: "+" });
    expect(ep.legal[0].text[0]).toMatch(/DESIGNATED CONTRACTING STATES/);
    expect(fam.members.some(isLatin)).toBe(false);
  });

  it("recognises Latin American members", () => {
    const xml = `<ops:world-patent-data xmlns:ops="http://ops.epo.org"><ops:patent-family legal="true" total-result-count="1">
      <ops:family-member family-id="1"><publication-reference><document-id document-id-type="docdb"><country>BR</country><doc-number>112015012345</doc-number><kind>A2</kind><date>20151020</date></document-id></publication-reference>
      <ops:legal code="B06A" desc="NOTIFICATION" infl=" "><ops:L007EP>2019-01-02</ops:L007EP></ops:legal></ops:family-member>
    </ops:patent-family></ops:world-patent-data>`;
    const fam = parseFamilyXml(xml);
    expect(fam.members.filter(isLatin)).toHaveLength(1);
    expect(fam.members[0].legal).toEqual([{ code: "B06A", description: "NOTIFICATION", date: "2019-01-02", influence: null, text: [] }]);
  });

  it("rejects responses without a patent family", () => {
    expect(() => parseFamilyXml("<x/>")).toThrow(FamilyParseError);
  });
});
