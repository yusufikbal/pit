import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizePatentNumber } from "../../patentNumber";
import { buildPatentResult } from "../../services/buildResult";
import { claimReferences, ClaimsParseError, englishOrFirst, parseClaimsXml, splitClaims } from "../claimsParser";
import { parseImageInquiry } from "../imageInquiryParser";
import { parseRegisterXml } from "../registerParser";

const fx = (f: string) => readFileSync(path.join(__dirname, "../__fixtures__", f), "utf8");

const wrap = (inner: string, kind = "B1") =>
  `<?xml version="1.0" encoding="UTF-8"?><ops:world-patent-data xmlns="http://www.epo.org/exchange" xmlns:ops="http://ops.epo.org"><ftxt:fulltext-documents xmlns="http://www.epo.org/fulltext" xmlns:ftxt="http://www.epo.org/fulltext"><ftxt:fulltext-document system="ops.epo.org" fulltext-format="text-only"><bibliographic-data><publication-reference data-format="docdb"><document-id><country>EP</country><doc-number>2962690</doc-number><kind>${kind}</kind></document-id></publication-reference></bibliographic-data>${inner}</ftxt:fulltext-document></ftxt:fulltext-documents></ops:world-patent-data>`;

describe("parseClaimsXml (real OPS response)", () => {
  it("EP2400812 A1: numbered claims, independent claims and back-references", () => {
    const p = parseClaimsXml(fx("claims-ep2400812-a1.xml"));
    expect(p).toMatchObject({ country: "EP", docNumber: "2400812", kind: "A1" });
    expect(p.sets).toHaveLength(1);
    const en = englishOrFirst(p.sets)!;
    expect(en.images).toEqual([]);
    expect(en.lang).toBe("EN");
    expect(en.claims.map((c) => c.number)).toEqual(en.claims.map((_, i) => i + 1));
    expect(en.claims[0].text).toMatch(/^A communication device \(100\) comprising:/);
    expect(en.claims[0].text).not.toMatch(/^1\./);
    expect(en.claims[0].text).toContain("\n"); // line structure kept
    expect(en.claims[0].independent).toBe(true);
    expect(en.claims[1]).toMatchObject({ number: 2, refersTo: [1], independent: false });
    expect(en.claims[3]).toMatchObject({ number: 4, refersTo: [2, 3] });
    expect(en.claims.filter((c) => c.independent).length).toBeGreaterThan(1);
    expect(en.claims.at(-1)?.text).toMatch(/computer process/);
  });
});

describe("parseClaimsXml (structure)", () => {
  it("orders the three official languages EN, DE, FR", () => {
    const p = parseClaimsXml(
      wrap(
        `<claims lang="fr"><claim><claim-text>1. Dispositif.</claim-text><claim-text>2. Dispositif selon la revendication 1.</claim-text></claim></claims>` +
          `<claims lang="de"><claim><claim-text>1. Vorrichtung.</claim-text><claim-text>2. Vorrichtung nach Anspruch 1.</claim-text></claim></claims>` +
          `<claims lang="en"><claim><claim-text>1. A device.</claim-text><claim-text>2. The device of claim 1.</claim-text></claim></claims>`,
      ),
    );
    expect(p.sets.map((s) => s.lang)).toEqual(["EN", "DE", "FR"]);
    for (const s of p.sets) expect(s.claims[1].refersTo).toEqual([1]);
    expect(englishOrFirst(p.sets)?.lang).toBe("EN");
  });

  it("falls back to the published language when there is no English text", () => {
    const p = parseClaimsXml(wrap(`<claims lang="de"><claim><claim-text>1. Vorrichtung.</claim-text></claim></claims>`, "A1"));
    expect(englishOrFirst(p.sets)?.lang).toBe("DE");
  });

  it("keeps inline images in reading order as markers", () => {
    const p = parseClaimsXml(
      wrap(
        `<claims lang="en"><claim><claim-text>1. A compound of formula (I)<img id="ib0001" file="imgb0001.tif" wi="80" he="40" img-content="chem" img-format="tif"/>wherein R is methyl.</claim-text>` +
          `<claim-text>2. The compound of claim 1 &lt;img file="imgb0002.tif" img-content="math"/&gt; as shown.</claim-text></claim></claims>`,
      ),
    );
    const en = p.sets[0];
    expect(en.claims[0].text).toBe("A compound of formula (I)[[IMG:0]]wherein R is methyl.");
    expect(en.claims[1].text).toContain("[[IMG:1]]");
    expect(en.claims[1].refersTo).toEqual([1]);
    expect(en.images).toEqual([
      { id: "ib0001", file: "imgb0001.tif", content: "chem", width: "80", height: "40" },
      { id: null, file: "imgb0002.tif", content: "math", width: null, height: null },
    ]);
  });

  it("joins claim texts that continue the previous claim", () => {
    expect(splitClaims(["1. A method comprising:", "a) heating;", "b) cooling.", "2. The method of claim 1."])).toEqual([
      { number: 1, text: "A method comprising:\na) heating;\nb) cooling." },
      { number: 2, text: "The method of claim 1." },
    ]);
  });

  it("numbers unnumbered claim texts", () => {
    expect(splitClaims(["A device."])).toEqual([{ number: 1, text: "A device." }]);
  });

  it("rejects responses that are not full-text documents", () => {
    expect(() => parseClaimsXml("<foo/>")).toThrow(ClaimsParseError);
  });
});

describe("claimReferences", () => {
  it.each([
    ["The device of claim 1, wherein", 2, [1]],
    ["The method according to claims 1 to 3, wherein", 5, [1, 2, 3]],
    ["The compound of any one of claims 1-4 or 6", 7, [1, 2, 3, 4, 6]],
    ["Composition according to any one of the preceding claims", 4, [1, 2, 3]],
    ["Use according to the preceding claim", 3, [2]],
    ["The device of any preceding claim, wherein", 5, [1, 2, 3, 4]],
    ["The Bluetooth network of any preceding claim 7 to 9, wherein", 10, [7, 8, 9]],
    ["Verfahren nach einem der Ansprüche 1 bis 3", 4, [1, 2, 3]],
    ["Procédé selon la revendication 2", 3, [2]],
    ["A kit comprising a guide RNA and a Cas9 protein.", 1, []],
  ])("%s", (text, own, expected) => {
    expect(claimReferences(text, own)).toEqual(expected);
  });
});

describe("publications in the patent result", () => {
  it("lists EP publications with dates and bulletin issues, oldest first", () => {
    const raw = parseRegisterXml(fx("register-biblio-ep2771468.xml"));
    const r = buildPatentResult(raw, normalizePatentNumber("EP2771468"), { query: "EP2771468", dataSource: "epo-ops", constituents: [] });
    expect(r.patent.publications).toEqual([
      { number: "EP2771468A1", kind: "A1", date: "2014-09-03", bulletin: "2014/36" },
      { number: "EP2771468B1", kind: "B1", date: "2015-02-11", bulletin: "2015/07" },
    ]);
  });
});

describe("parseImageInquiry (real OPS response)", () => {
  it("finds the full document and the claims pages of the requested kind", () => {
    const b1 = parseImageInquiry(fx("image-inquiry-ep2400812-a1.xml"), "B1");
    expect(b1).toMatchObject({ kind: "B1", link: "published-data/images/EP/2400812/B1/fullimage", totalPages: 17, claims: { from: 8, to: 13 } });
    const a1 = parseImageInquiry(fx("image-inquiry-ep2400812-a1.xml"), "A1");
    expect(a1).toMatchObject({ totalPages: 18, claims: { from: 9, to: 10 } });
    expect(parseImageInquiry(fx("image-inquiry-ep2400812-a1.xml"), "B2")).toBeNull();
  });
});
