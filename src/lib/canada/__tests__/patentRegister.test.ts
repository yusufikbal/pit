import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { hcDate, parsePatentRegisterZip, patentsForIngredients } from "../patentRegister";

// Shaped like the Health Canada data dictionary (field names in order); delimiter and date format vary.
const DRUGS = [
  "DRUG_ID|MEDICINAL_INGREDIENT|BRAND_NAME|ROUTE_OF_ADMINISTRATION|STRENGTH_PER_UNIT|HUMAN_OR_VET|THERAPEUTIC_CLASS|DOSAGE_FORM|DIN",
  "101|DOLUTEGRAVIR (DOLUTEGRAVIR SODIUM), LAMIVUDINE|DOVATO|ORAL|50 MG / 300 MG|Human|ANTIVIRAL|TABLET|02491753",
  "102|DOLUTEGRAVIR (DOLUTEGRAVIR SODIUM)|TIVICAY|ORAL|50 MG|Human|ANTIVIRAL|TABLET|02414945",
  "103|EXAMPLEVET|VETDRUG|ORAL|1 MG|Veterinary|X|TABLET|0000",
].join("\n");
const PATENTS = [
  "FORM_ID|DRUG_ID|PATENT_NUMBER|CATEGORY|FILING_DATE|DATE_GRANTED|EXPIRATION_DATE|SERVICE_COMPANY_NAME",
  "1|101|2606282|Medicinal ingredient|28-APR-06|10-JUN-14|28-APR-26|X",
  "2|101|3003988|Formulation|2016-01-24 00:00:00|2021-03-02 00:00:00|2031-01-24 00:00:00|X",
  "3|102|2606282|Medicinal ingredient|28-APR-06|10-JUN-14|28-APR-26|X",
  "4|103|9999999|Medicinal ingredient|01-JAN-10|01-JAN-12|01-JAN-30|X",
].join("\n");

describe("Health Canada Patent Register", () => {
  const zip = zipSync({ "Drugs.txt": strToU8(DRUGS), "Patent_Service.txt": strToU8(PATENTS), "Submission_Certif.txt": strToU8("SUB_FORM_ID|DRUG_ID\n1|101") });
  const parsed = parsePatentRegisterZip(zip);

  it("reads the tables, human use only", () => {
    expect(parsed.errors).toEqual([]);
    expect(parsed.drugs.map((d) => d.brand)).toEqual(["DOVATO", "TIVICAY"]);
    expect(parsed.patents).toHaveLength(3);
    expect(parsed.files.map((f) => f.table).sort()).toEqual(["Drugs", "Patent_Service", "Submission_Certif (not used)"]);
  });

  it("reads Oracle-style dates", () => {
    expect(hcDate("28-APR-26")).toBe("2026-04-28");
    expect(hcDate("2031-01-24 00:00:00")).toBe("2031-01-24");
    expect(hcDate("24/01/2031")).toBe("2031-01-24");
  });

  it("lists the patents of products with exactly these ingredients", () => {
    const list = patentsForIngredients(["dolutegravir", "lamivudine"], parsed);
    expect(list.map((p) => [p.patent, p.category, p.expires, p.brands])).toEqual([
      ["2606282", "Medicinal ingredient", "2026-04-28", ["DOVATO"]],
      ["3003988", "Formulation", "2031-01-24", ["DOVATO"]],
    ]);
  });
});
