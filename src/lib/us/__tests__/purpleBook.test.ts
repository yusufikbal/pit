import { describe, expect, it } from "vitest";
import { latestDownload, parsePurpleBook, pbDate, properCore, purpleFor, referenceProduct } from "../purpleBook";

const H =
  "N/R/U,Applicant,BLA Number,Proprietary Name,Proper Name,License Type,Strength,Dosage Form,Route of Administration,Product Presentation,Marketing Status,Licensure,Approval Date,Inter. Approval Date,Ref. Product Proper Name,Ref. Product Proprietary Name,Supplement Number,Submission Type,Inter. Supplement Number,License Number,Product Number,Center,Date of First Licensure,Exclusivity Expiration Date,First Interchangeable Exclusivity Exp. Date,Ref. Product Exclusivity Exp. Date,Orphan Exclusivity Exp. Date,Patent List Provided";
// Rows as in FDA's November 2026 file (shortened): a changes section, then the full contents.
const CSV = [
  "Purple Book Monthly Historical Data Changes Report - November 2026,,,",
  ",,,",
  "Newly Approved Products (N)  / Products Added in Current Release (R) / Updated Products (U),,,",
  H,
  'U,"Changed Co",999999,Ignored,ignoredmab,351(a),1MG,Injection,Intravenous,Vial,Rx,Licensed,"June 1, 2020",, ,,0,Original,,1,001,CDER,,,,,,',
  ",,,",
  H,
  '"","Regeneron Pharmaceuticals, Inc.",125387,Eylea,aflibercept,351(a),2MG/0.05ML,Injection,Intravitreal,Vial,Rx,Licensed,"November 18, 2011",, ,,0,Original,,1760,001,CDER,"November 18, 2011",,,"May 18, 2024","February 8, 2030",',
  ',"Biocon Biologics Inc.",761274,Yesafili,aflibercept-jbvf,351(k) Interchangeable,2MG/0.05ML,Injection ,Intravitreal,Vial,Rx,Licensed,"May 20, 2024","May 20, 2024",aflibercept,Eylea,,Original,,2,001,CDER,,,"October 22, 2026",,,',
  ',"AbbVie Inc.",125057,Humira,adalimumab,351(a),40MG/0.8ML,Injection ,Subcutaneous,Autoinjector,Rx,Licensed,"December 31, 2002",, ,,0,Original,,1889,001,CDER,,,,,"February 24, 2028",YES',
].join("\n");

describe("Purple Book", () => {
  const pb = parsePurpleBook(CSV);

  it("reads only the full-contents section, one entry per BLA", () => {
    expect(pb.edition).toBe("November 2026");
    expect(pb.products.map((p) => p.bla)).toEqual(["BLA 125387", "BLA 761274", "BLA 125057"]);
  });

  it("keeps FDA's published exclusivity dates and licence types", () => {
    const eylea = pb.products[0];
    expect(eylea).toMatchObject({ licence: "351(a)", firstLicensure: "2011-11-18", refExclusivity: "2024-05-18", orphanExclusivity: ["2030-02-08"] });
    expect(pb.products[1]).toMatchObject({ licence: "351(k) Interchangeable", interchangeableExclusivity: "2026-10-22", reference: "aflibercept (Eylea)" });
    // No reference product exclusivity published for Humira: left empty, not computed.
    expect(pb.products[2].refExclusivity).toBeNull();
  });

  it("matches the ingredient with and without the FDA suffix", () => {
    expect(properCore("aflibercept-jbvf")).toBe("aflibercept");
    const list = purpleFor(["Aflibercept"], pb.products);
    expect(list).toHaveLength(2);
    expect(referenceProduct(list)?.brands).toEqual(["Eylea"]);
    expect(purpleFor(["semaglutide"], pb.products)).toEqual([]);
  });

  it("dates and the newest monthly file", () => {
    expect(pbDate("June 17, 2003")).toBe("2003-06-17");
    expect(pbDate("")).toBeNull();
    const html =
      '<a href="https://www.accessdata.fda.gov/drugsatfda_docs/PurpleBook/2026/purplebook-search-October-data-download.csv">' +
      '<a href="https://www.accessdata.fda.gov/drugsatfda_docs/PurpleBook/2026/purplebook-search-November-data-download.csv">' +
      '<a href="https://www.accessdata.fda.gov/drugsatfda_docs/PurpleBook/2025/purplebook-search-December-data-download.csv">';
    expect(latestDownload(html)).toContain("2026/purplebook-search-November");
  });
});
