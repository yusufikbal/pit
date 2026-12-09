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

describe("Patent Register: other layouts", () => {
  const utf16 = (s: string) => {
    const b = new Uint8Array(2 + s.length * 2);
    b[0] = 0xff;
    b[1] = 0xfe;
    for (let i = 0; i < s.length; i++) {
      b[2 + i * 2] = s.charCodeAt(i) & 0xff;
      b[3 + i * 2] = s.charCodeAt(i) >> 8;
    }
    return b;
  };

  it("reads UTF-16 tables with quoted, spaced headers", () => {
    const drugs = '"Drug ID","Medicinal Ingredient","Brand Name","Route","Strength","Human or Vet","Class","Dosage Form","DIN"\r\n"7","RUXOLITINIB (RUXOLITINIB PHOSPHATE)","OPZELURA","TOPICAL","1.5 %","Human","X","CREAM","02530000"\r\n';
    const pats = '"Form ID","Drug ID","Patent Number","Category","Filing Date","Date Granted","Expiration Date"\r\n"1","7","3022000","Formulation","2017-06-01","2022-01-01","2037-06-01"\r\n';
    const p = parsePatentRegisterZip(zipSync({ "a/Drugs.txt": utf16(drugs), "a/Patent_Service.txt": utf16(pats) }));
    expect(p.errors).toEqual([]);
    expect(p.drugs[0]).toMatchObject({ drugId: "7", brand: "OPZELURA" });
    expect(p.patents[0]).toMatchObject({ patent: "3022000", expires: "2037-06-01" });
  });

  it("reads tables without a header row, by file name and width, also inside a nested archive", () => {
    const drugs = "7|RUXOLITINIB|OPZELURA|TOPICAL|1.5 %|Human|X|CREAM|02530000\n";
    const pats = "1|7|3022000|Formulation|01-JUN-17|01-JAN-22|01-JUN-37|Co|A|B|C|D|E|F|G\n";
    const inner = zipSync({ "DRUG.TXT": strToU8(drugs), "PATENT_SERVICE.TXT": strToU8(pats) });
    const p = parsePatentRegisterZip(zipSync({ "Patent.zip": inner }));
    expect(p.errors).toEqual([]);
    expect(p.patents[0]).toMatchObject({ drugId: "7", expires: "2037-06-01" });
  });

  it("says what it found when nothing matches", () => {
    const p = parsePatentRegisterZip(zipSync({ "readme.txt": strToU8("Hello") }));
    expect(p.errors[0]).toContain("readme.txt");
  });
});

describe("Patent Register: Health Canada's real layout", () => {
  // Headers as in Patent.zip: leading "#", _E / _F language suffixes, English and French files.
  const drugsE =
    "#DRUG_ID,MEDICINAL_INGREDIENT_E,BRAND_NAME_E,ROUTE_OF_ADMINISTRATION_E,STRENGTH_PER_UNIT_E,HUMAN_OR_VET_E,THERAPEUTIC_CLASS,DOSAGE_FORM_E,DIN\n" +
    '7,"RUXOLITINIB (RUXOLITINIB PHOSPHATE)",OPZELURA,TOPICAL,1.5 %,Human,X,CREAM,02530000\n';
  const drugsF =
    "#DRUG_ID,MEDICINAL_INGREDIENT_F,BRAND_NAME_F,ROUTE_OF_ADMINISTRATION_F,STRENGTH_PER_UNIT_F,HUMAN_OR_VET_F,THERAPEUTIC_CLASS,DOSAGE_FORM_F,DIN\n" +
    '7,"RUXOLITINIB",OPZELURA,TOPIQUE,1.5 %,Humain,X,CRÈME,02530000\n';
  const patE =
    "#DRUG_ID,FORM_ID,PATENT_NUMBER,CATEGORY,FILING_DATE,DATE_GRANTED,EXPIRATION_DATE,SERVICE_COMPANY_NAME_E,FIRST_NAME,LAST_NAME,POSITION_TITLE,ADDRESS,CITY_NAME_E\n" +
    "7,11,3022000,Formulation,2017-06-01,2022-01-01,2037-06-01,Co,A,B,C,D,E\n";
  const subE = "#SUB_FORM_ID,DRUG_ID,FORM_ID,SUBMISSION_NUMBER\n1,7,11,123\n";

  it("reads the English tables and skips the French copies", () => {
    const p = parsePatentRegisterZip(
      zipSync({
        "drugs_e.txt": strToU8(drugsE),
        "drugs_f.txt": strToU8(drugsF),
        "patent-service_e.txt": strToU8(patE),
        "patent-service_f.txt": strToU8(patE),
        "submission-certif_e.txt": strToU8(subE),
      }),
    );
    expect(p.errors).toEqual([]);
    expect(p.drugs).toHaveLength(1);
    expect(p.drugs[0]).toMatchObject({ drugId: "7", ingredients: "RUXOLITINIB (RUXOLITINIB PHOSPHATE)", brand: "OPZELURA" });
    expect(p.patents).toEqual([{ drugId: "7", patent: "3022000", category: "Formulation", filed: "2017-06-01", granted: "2022-01-01", expires: "2037-06-01" }]);
    expect(p.files.filter((f) => f.table === "French copy (not used)")).toHaveLength(2);
  });
});
