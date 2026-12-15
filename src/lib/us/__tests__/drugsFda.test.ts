import { describe, expect, it } from "vitest";
import { blaQuery, parseApplications } from "../drugsFda";

const raw = [
  {
    application_number: "BLA125057",
    sponsor_name: "ABBVIE INC",
    products: [{ brand_name: "HUMIRA", reference_drug: "Yes", dosage_form: "INJECTABLE", route: "SUBCUTANEOUS", marketing_status: "Prescription" }],
    submissions: [{ submission_type: "ORIG", submission_status: "AP", submission_status_date: "20021231" }],
  },
  {
    application_number: "BLA761118",
    sponsor_name: "PFIZER INC",
    products: [{ brand_name: "ABRILADA", reference_drug: "No", dosage_form: "INJECTABLE", route: "SUBCUTANEOUS" }],
    submissions: [{ submission_type: "ORIG", submission_status: "AP", submission_status_date: "20191115" }],
  },
];

describe("Drugs@FDA biologics", () => {
  it("reads the reference product and original approval", () => {
    const apps = parseApplications(raw, "injectable");
    expect(apps[0]).toMatchObject({ application: "BLA 125057", approved: "2002-12-31", reference: true, brands: ["HUMIRA"] });
    expect(apps[1].reference).toBe(false);
    expect(parseApplications(raw, "oral")).toHaveLength(0);
  });
  it("query: every ingredient and BLAs only", () => {
    expect(blaQuery(["Adalimumab"])).toBe('products.active_ingredients.name:"ADALIMUMAB"+AND+application_number:BLA*');
  });
});
