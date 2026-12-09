import { describe, expect, it } from "vitest";
import { mergeProducts, mriFirstAuthorisation, mriProductsFor, parseMriRows, readCsv, toIsoDate, type MriData } from "../model";

const CSV = `Product Name;Active Substance;Procedure Number;Procedure Type;Outcome;Date of Outcome;RMS;CMS;MA Holder;Legal Basis
Exampletin 10 mg tablets;exampletin;NL/H/1234/001/DC;DCP;Positive;15/03/2015;NL;DE, FR;Pharma A;Article 8(3) full application
Exampletin Generic;exampletin;DE/H/5678/001/DC;DCP;Positive;01/06/2024;DE;NL;Generico;Article 10(1) generic
Combo X;exampletin + secondin;FR/H/0001/001/DC;DCP;Positive;2019-02-01;FR;BE;Pharma B;Article 10b fixed combination
Earlyline;exampletin;SE/H/0002/001/MR;MRP;Withdrawn;01.01.2010;SE;DK;Pharma C;Article 8(3)`;

describe("MRI export", () => {
  const parsed = parseMriRows(readCsv(CSV));

  it("finds the header and maps the columns", () => {
    expect(parsed.errors).toEqual([]);
    expect(parsed.mapping).toMatchObject({
      name: "Product Name",
      inn: "Active Substance",
      procedure: "Procedure Number",
      type: "Procedure Type",
      outcome: "Outcome",
      date: "Date of Outcome",
      rms: "RMS",
      cms: "CMS",
      holder: "MA Holder",
      legalBasis: "Legal Basis",
    });
    expect(parsed.products).toHaveLength(4);
    expect(parsed.products[2].inn).toEqual(["exampletin", "secondin"]);
  });

  it("reads dates in the usual formats", () => {
    expect(toIsoDate("15/03/2015")).toBe("2015-03-15");
    expect(toIsoDate("01.01.2010")).toBe("2010-01-01");
    expect(toIsoDate("2019-02-01T00:00:00")).toBe("2019-02-01");
    expect(toIsoDate(42078)).toBe("2015-03-15");
  });

  it("earliest positive, non-generic authorisation of exactly these substances", () => {
    const data: MriData = { meta: { version: 1, updatedAt: "", updatedBy: "", files: [], products: 4 }, products: parsed.products };
    const list = mriProductsFor(["Exampletin"], data);
    expect(list.map((p) => p.name)).toEqual(["Earlyline", "Exampletin 10 mg tablets", "Exampletin Generic"]);
    // Earlyline was withdrawn, the generic does not start data protection.
    expect(mriFirstAuthorisation(list)).toMatchObject({ date: "2015-03-15", name: "Exampletin 10 mg tablets (NL/H/1234/001/DC)" });
  });

  it("merges uploads", () => {
    const m = mergeProducts(parsed.products.slice(0, 2), parsed.products.slice(1));
    expect(m).toMatchObject({ added: 2, updated: 1 });
    expect(m.products).toHaveLength(4);
  });

  it("reports a file without a usable header", () => {
    expect(parseMriRows([["a", "b"], ["c", "d"]]).errors.length).toBe(1);
  });
});
