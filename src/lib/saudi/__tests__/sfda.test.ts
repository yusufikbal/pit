import { describe, expect, it } from "vitest";
import { parseSfdaRows, saProductsFor } from "../sfda";

const rows = [
  ["TradeName", "ScientificName", "Size", "SizeUnit", "DrugType", "DrugTypeAr", "LegalStatus", "LegalStatusAr", "Manufacturer_Name", "Manufacturer_Country"],
  ["Ozempic", "SEMAGLUTIDE", null, null, "Biological", "", "Prescription", "", "NOVO NORDISK", "Denmark"],
  ["Ozempic", "SEMAGLUTIDE", null, null, "Biological", "", "Prescription", "", "NOVO NORDISK", "Denmark"],
  ["JARDIANCE 10 mg film-coated tablet", "EMPAGLIFLOZIN", null, null, "NCE", "", "Prescription", "", "BOEHRINGER INGELHEIM", "Germany"],
  ["SYNJARDY 5/850 mg Film-coated Tablet", "EMPAGLIFLOZIN, METFORMIN HYDROCHLORIDE", null, null, "NCE", "", "Prescription", "", "BOEHRINGER INGELHEIM", "Germany"],
] as never;

describe("SFDA open data", () => {
  const list = parseSfdaRows(rows, "import");
  it("reads rows once, with SFDA drug type", () => {
    expect(list).toHaveLength(3);
    expect(list[0]).toMatchObject({ trade: "Ozempic", type: "Biological", origin: "import" });
  });
  it("matches mono and combination products; filters by a form written in the trade name", () => {
    expect(saProductsFor(["Empagliflozin"], "oral", list).map((p) => p.trade)).toEqual(["JARDIANCE 10 mg film-coated tablet"]);
    expect(saProductsFor(["Empagliflozin"], "injectable", list)).toHaveLength(0);
    expect(saProductsFor(["Empagliflozin", "Metformin"], null, list).map((p) => p.trade)).toEqual(["SYNJARDY 5/850 mg Film-coated Tablet"]);
    expect(saProductsFor(["Semaglutide"], "injectable", list).map((p) => p.trade)).toEqual(["Ozempic"]);
  });
});
