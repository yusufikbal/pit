import { describe, expect, it } from "vitest";
import { EDE_AE } from "../adapters";
import { diffRecords, mergeRecords, normalizeDate, parseOfficialFile, splitIngredients } from "../importer";
import { earliestFound, matchProducts } from "../match";

const enc = (s: string) => new TextEncoder().encode(s);
// Test file in the layout of the EDE directory list (column names as on the page, 17.12.2026). The
// first three rows are copied from the directory; the others are TEST DATA for the matching rules.
const CSV = [
  "Product name,Active Ingredient,Classification,Strength,Form,Manufacturer,Country of origin,Status,Registered On",
  '(KSPICO) SODIUM CHLORIDE 0.45% w/v,Sodium Chloride,Conventional Medicines,0.45% w/v,Infusion,"KUWAIT SAUDI PHARMACEUTICAL INDUSTRIES CO. (KSPICO), Kuwait, Sabhan",Kuwait,Active,13 Oct 2019',
  '(KSPICO) SODIUM CHLORIDE 0.45% w/v,Sodium Chloride,Conventional Medicines,0.45% w/v,Infusion,"KUWAIT SAUDI PHARMACEUTICAL INDUSTRIES CO. (KSPICO), Kuwait, Sabhan",Kuwait,Active,13 Oct 2019',
  '"0.45% SODIUM CHLORIDE INJECTION, USP [WELLPHARMA]",Sodium Chloride,Conventional Medicines,0.45 g/100ml [0.45%],Infusion,"WELLPHARMA MEDICAL SOLUTIONS LLC, United Arab Emirates, Abu Dhabi",United Arab Emirates,Active,09 Mar 2016',
  "TEST-A 1 mg,Semaglutide,Conventional Medicines,1 mg,Solution for injection in pre-filled pen,Maker,Denmark,Active,01 Feb 2020",
  "TEST-B 7 mg,Semaglutide,Conventional Medicines,7 mg,Tablet,Maker,Denmark,Active,15 Jan 2022",
  "TEST-C,Empagliflozin + Metformin Hydrochloride,Conventional Medicines,12.5/1000 mg,Film-coated tablet,Maker,Germany,Active,2019-05-02",
  "TEST-D,Empagliflozin,Conventional Medicines,10 mg,Film-coated tablet,Maker,Germany,Active,31/12/2015",
  "TEST-E,Tenofovir disoproxil fumarate,Conventional Medicines,300 mg,Tablet,Maker,India,Active,02/03/2014",
  "TEST-F,Tenofovir alafenamide fumarate,Conventional Medicines,25 mg,Tablet,Maker,Ireland,Active,not a date",
  "TEST-G,Empaglifozin,Conventional Medicines,25 mg,Tablet,Maker,Germany,Active,",
  ",Nothing,Conventional Medicines,,,,,,",
].join("\n");

describe("official file import (EDE adapter)", () => {
  const parsed = parseOfficialFile(enc(CSV), "ede.csv", EDE_AE, { now: "2026-12-17T10:00:00.000Z" });

  it("recognises the columns, normalises dates, reports faulty rows and duplicates", () => {
    expect(Object.keys(parsed.mapping)).toEqual(expect.arrayContaining(["product_name", "active_ingredient_raw", "strength", "dosage_form", "registration_date", "registration_status"]));
    expect(parsed.records).toHaveLength(9);
    expect(parsed.duplicates).toBe(1);
    expect(parsed.records[0]).toMatchObject({ country_code: "AE", registration_date: "2019-10-13", country_of_origin: "Kuwait", marketing_authorisation_holder: null });
    expect(parsed.records.find((r) => r.product_name === "TEST-D")!.registration_date).toBe("2015-12-31");
    expect(parsed.issues.map((i) => i.message)).toEqual(expect.arrayContaining(['Date not read: "not a date" (kept empty).', "No product name: row skipped."]));
    expect(parsed.records[0].registration_date_type).toMatch(/not assumed to be the first UAE authorisation/);
  });

  it("dates and ingredient lists", () => {
    expect(normalizeDate("13 Oct 2019", "dmy")).toBe("2019-10-13");
    expect(normalizeDate("05/04/2020", "dmy")).toBe("2020-04-05");
    expect(normalizeDate("12/31/2020", "dmy")).toBe("2020-12-31");
    expect(normalizeDate(43831, "dmy")).toBe("2020-01-01");
    expect(normalizeDate("32.01.2020", "dmy")).toBeNull();
    expect(splitIngredients("EMPAGLIFLOZIN, METFORMIN HYDROCHLORIDE")).toEqual(["empagliflozin", "metformin hydrochloride"]);
    expect(splitIngredients("Umeclidinium bromide / Vilanterol trifenatate")).toEqual(["umeclidinium bromide", "vilanterol trifenatate"]);
  });

  it("matching keeps forms, combinations, esters and near spellings apart", () => {
    const sema = matchProducts(["Semaglutide"], "injectable", parsed.records);
    expect(sema.products.map((p) => p.product_name)).toEqual(["TEST-A 1 mg"]);
    expect(sema.otherForms.map((p) => p.product_name)).toEqual(["TEST-B 7 mg"]);
    const empa = matchProducts(["Empagliflozin"], null, parsed.records);
    expect(empa.products.map((p) => p.product_name)).toEqual(["TEST-D"]);
    expect(empa.combinations.map((p) => p.product_name)).toEqual(["TEST-C"]);
    expect(empa.candidates.map((p) => p.product_name)).toEqual(["TEST-G"]);
    expect(matchProducts(["Empagliflozin", "Metformin"], null, parsed.records).products.map((p) => p.product_name)).toEqual(["TEST-C"]);
    expect(matchProducts(["Tenofovir alafenamide"], null, parsed.records).products.map((p) => p.product_name)).toEqual(["TEST-F"]);
    expect(matchProducts(["Tenofovir"], null, parsed.records).products).toEqual([]);
    expect(earliestFound(sema.products)?.registration_date).toBe("2020-02-01");
  });

  it("diff and merge: new / changed / removed, partial files keep the rest", () => {
    const changed = parsed.records.map((r) => (r.product_name === "TEST-D" ? { ...r, raw_record_hash: "x", registration_status: "Cancelled" } : r));
    const next = changed.filter((r) => r.product_name !== "TEST-E");
    const d = diffRecords(parsed.records, next, "replace");
    expect([d.added, d.changed, d.removed]).toEqual([0, 1, 1]);
    expect(diffRecords(parsed.records, next, "merge").removed).toBe(0);
    expect(mergeRecords(parsed.records, next.slice(0, 2), "merge")).toHaveLength(9);
  });
});
