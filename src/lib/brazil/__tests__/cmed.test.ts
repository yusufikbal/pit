import { describe, expect, it } from "vitest";
import { withCmed, type BrProduct } from "../anvisa";
import { cmedCollector, cmedGroups } from "../cmed";

describe("CMED presentations", () => {
  it("route groups from Brazilian abbreviations (real presentation texts)", () => {
    expect(cmedGroups("1,34 MG/ML SOL INJ SC CT CAR VD TRANS X 1,5 ML + CAN APLIC + 6 AGU")).toEqual(["injectable"]);
    expect(cmedGroups("50 MG COM REV CT BL AL AL X 30")).toEqual(["oral"]);
    expect(cmedGroups("400 MG CAP GEL MOLE CT BL AL PLAS TRANS X 30")).toEqual(["oral"]);
    expect(cmedGroups("30 MG/G POM OFT CT BG AL X 4,5")).toEqual(["ophthalmic"]);
    expect(cmedGroups("25 MG/G+12,5MG/G CREM VAG CT BG AL X 60G + APLIC")).toEqual(["rectal-vaginal"]);
    expect(cmedGroups("100 MG/ML SOL INJ IV/INAL CT 5 AMP VD AMB X 3 ML")).toEqual(["inhalation", "injectable"]);
    expect(cmedGroups("15 MG/G CREM DERM CT BG AL X 30 G")).toEqual(["topical"]);
    expect(cmedGroups("40 MG/ML SUS CT FR PLAS AMB X 10 ML")).toEqual([]);
  });

  it("indexes by the 9-digit ANVISA registration and filters by form", () => {
    const c = cmedCollector();
    c.row(["SUBSTÂNCIA", "REGISTRO", "PRODUTO", "APRESENTAÇÃO", "TIPO DE PRODUTO (STATUS DO PRODUTO)"]);
    c.row(["SEMAGLUTIDA", "1176600360042", "OZEMPIC", "1,34 MG/ML SOL INJ CT X 1 CAR", "Biológico"]);
    c.row(["SEMAGLUTIDA", "1176600420010", "RYBELSUS", "3 MG COM CT BL AL AL X 30", "Novo"]);
    expect(c.index["117660036"]).toMatchObject({ type: "Biológico", groups: ["injectable"] });
    const p = (name: string, registration: string): BrProduct => ({ name, registration, category: "", date: null, holder: null, active: true, inn: ["semaglutida"] });
    const out = withCmed([p("OZEMPIC", "117660036"), p("RYBELSUS", "117660042"), p("UNPRICED", "100000001")], c.index, "injectable");
    expect(out.products.map((x) => x.name)).toEqual(["OZEMPIC", "UNPRICED"]);
    expect(out.excluded.map((x) => x.name)).toEqual(["RYBELSUS"]);
    expect(out.products[0].presentations?.[0]).toContain("SOL INJ");
  });
});
