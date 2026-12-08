import { describe, expect, it } from "vitest";
import { euProtection, parseEmaRows, sameSubstances } from "../medicines";

/** Rows in the layout of the EMA "Medicines" report (values abridged from the published file). */
const header = [
  "Category", "Name of medicine", "EMA product number", "Medicine status", "Opinion status", "Latest procedure",
  "International non-proprietary name (INN) / common name", "Active substance", "Therapeutic area (MeSH)", "Species",
  "Patient safety", "ATC code (human)", "ATCvet", "Group", "Group vet", "Therapeutic indication", "Accelerated assessment",
  "Additional monitoring", "Advanced therapy", "Biosimilar", "Conditional approval", "Exceptional circumstances", "Generic",
  "Orphan medicine", "PRIME", "Marketing authorisation developer / applicant / holder", "European Commission decision date",
  "Start of rolling review date", "Start of evaluation date", "Opinion adopted date", "Withdrawal of application date",
  "Marketing authorisation date", "Refusal date", "Withdrawal / expiry / revocation / lapse of marketing authorisation date",
  "Suspension date", "Revision number", "First published date", "Last updated date", "Medicine URL",
];
const row = (o: Record<string, string>) => header.map((h) => o[h] ?? null);
const rows = [
  ["Content type:", "Medicine", "Output automatically generated from content on www.ema.europa.eu", "08/12/2026 - 06:00"],
  [],
  header,
  row({ Category: "Human", "Name of medicine": "Dovato", "International non-proprietary name (INN) / common name": "dolutegravir;lamivudine", Generic: "No", Biosimilar: "No", "Orphan medicine": "No", "Marketing authorisation date": "01/07/2019", "Medicine status": "Authorised", "Medicine URL": "https://www.ema.europa.eu/en/medicines/human/EPAR/dovato" }),
  row({ Category: "Human", "Name of medicine": "Dolutegravir/Lamivudine Generic", "International non-proprietary name (INN) / common name": "lamivudine;dolutegravir", Generic: "Yes", Biosimilar: "No", "Orphan medicine": "No", "Marketing authorisation date": "01/02/2030" }),
  row({ Category: "Human", "Name of medicine": "Tivicay", "International non-proprietary name (INN) / common name": "dolutegravir", Generic: "No", Biosimilar: "No", "Orphan medicine": "No", "Marketing authorisation date": "16/01/2014" }),
  row({ Category: "Human", "Name of medicine": "Bylvay", "International non-proprietary name (INN) / common name": "odevixibat", Generic: "No", Biosimilar: "No", "Orphan medicine": "Yes", "Marketing authorisation date": "16/07/2021" }),
  row({ Category: "Veterinary", "Name of medicine": "VetDrug", "International non-proprietary name (INN) / common name": "dolutegravir", "Marketing authorisation date": "01/01/2010" }),
];

describe("EMA medicines", () => {
  const data = parseEmaRows(rows);

  it("reads human medicines only, with INN lists and dates", () => {
    expect(data.generated).toBe("08/12/2026 - 06:00");
    expect(data.medicines.map((m) => m.name)).toEqual(["Dovato", "Dolutegravir/Lamivudine Generic", "Tivicay", "Bylvay"]);
    expect(data.medicines[0]).toMatchObject({ inn: ["dolutegravir", "lamivudine"], authorised: "2019-07-01", generic: false, url: expect.stringContaining("dovato") });
  });

  it("matches exactly the same substances", () => {
    expect(sameSubstances(["Dolutegravir", "Lamivudine"], ["lamivudine", "dolutegravir"])).toBe(true);
    expect(sameSubstances(["Dolutegravir"], ["dolutegravir", "lamivudine"])).toBe(false);
    expect(sameSubstances(["Abacavir", "Dolutegravir", "Lamivudin"], ["abacavir", "dolutegravir", "lamivudine"])).toBe(true);
  });

  it("8 + 2 + 1 years from the first authorisation of the reference medicine; generics counted, not used", () => {
    expect(euProtection(["Dolutegravir", "Lamivudine"], data)).toMatchObject({
      reference: { name: "Dovato" },
      dataExclusivityEnd: "2027-07-01",
      marketProtectionEnd: "2029-07-01",
      marketProtectionMaxEnd: "2030-07-01",
      orphan: [],
      generics: 1,
    });
    expect(euProtection(["Dolutegravir"], data)?.reference?.name).toBe("Tivicay");
    expect(euProtection(["Unknownmab"], data)).toBeNull();
  });

  it("orphan market exclusivity: 10 years from the orphan authorisation", () => {
    expect(euProtection(["Odevixibat"], data)?.orphan).toEqual([{ medicine: expect.objectContaining({ name: "Bylvay" }), end: "2031-07-16" }]);
  });

  it("rejects files without the expected header", () => {
    expect(() => parseEmaRows([["x"], ["y"]])).toThrow(/header/);
  });
});
