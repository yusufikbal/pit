import { describe, expect, it } from "vitest";
import { cleanInn, coProducts, coProductsFor, coStem } from "../invima";

const rows = [
  { expediente: "1", producto: "OZEMPIC® (1.34 MG/ML)", titular: "NOVO NORDISKA/S", registrosanitario: "INVIMA 2019M-0019473", fechaexpedicion: "12/02/2019", estadoregistro: "Vigente", viaadministracion: "SUBCUTANEA", formafarmaceutica: "SOLUCION INYECTABLE", principioactivo: "SEMAGLUTIDA" },
  { expediente: "1", producto: "OZEMPIC® (1.34 MG/ML)", titular: "NOVO NORDISKA/S", registrosanitario: "INVIMA 2019M-0019473", fechaexpedicion: "12/02/2019", estadoregistro: "Vigente", viaadministracion: "SUBCUTANEA", principioactivo: "SEMAGLUTIDA" },
  { expediente: "2", producto: "RYBELSUS® 3 MG TABLETAS", titular: "NOVO NORDISK A/S", registrosanitario: "INVIMA 2021MBT-0000042", fechaexpedicion: "12/24/2021", estadoregistro: "Vigente", viaadministracion: "ORAL", principioactivo: "SEMAGLUTIDA" },
  { expediente: "3", producto: "DOVATO", titular: "GSK", fechaexpedicion: "01/02/2020", estadoregistro: "Vigente", viaadministracion: "ORAL", principioactivo: "DOLUTEGRAVIR SODICO 52.60 MG EQUIVALENTE A DOLUTEGRAVIR BASE" },
  { expediente: "3", producto: "DOVATO", titular: "GSK", fechaexpedicion: "01/02/2020", estadoregistro: "Vigente", viaadministracion: "ORAL", principioactivo: "LAMIVUDINA" },
];

describe("INVIMA CUM", () => {
  const list = coProducts(rows);
  it("one product per file, with all its ingredients", () => {
    expect(list.map((p) => [p.name, p.ingredients.length, p.issued])).toEqual([
      ["OZEMPIC (1.34 MG/ML)", 1, "2019-12-02"],
      ["RYBELSUS 3 MG TABLETAS", 1, "2021-12-24"],
      ["DOVATO", 2, "2020-01-02"],
    ]);
  });
  it("matches ingredients and route", () => {
    expect(coProductsFor(["Semaglutide"], "injectable", list).map((p) => p.name)).toEqual(["OZEMPIC (1.34 MG/ML)"]);
    expect(coProductsFor(["Semaglutide"], "oral", list).map((p) => p.name)).toEqual(["RYBELSUS 3 MG TABLETAS"]);
    expect(coProductsFor(["Dolutegravir", "Lamivudine"], null, list).map((p) => p.name)).toEqual(["DOVATO"]);
  });
  it("cleans free-text ingredients", () => {
    expect(cleanInn("DOLUTEGRAVIR (COMO SÓDICO)")).toBe("DOLUTEGRAVIR");
    expect(cleanInn("DOLUTEGRAVIR SODICO 52.6 MG EQUIVALENTE A DOLUTEGRAVIR")).toBe("DOLUTEGRAVIR SODICO");
  });
  it("search stem in Spanish spelling", () => {
    expect(coStem("Phenylephrine")).toBe("FENILE");
    expect(coStem("Semaglutide")).toBe("SEMAGL");
  });
});
