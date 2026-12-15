import { describe, expect, it } from "vitest";
import { caProductsFor, isMarketed, type CaProduct } from "../dpd";

const p = (brand: string, routes: string[], ingredients: string[], status = "Marketed"): CaProduct => ({ din: "1", brand, company: "X", status, statusDate: null, marketed: null, routes, ingredients });
const list = [p("OZEMPIC", ["Subcutaneous"], ["SEMAGLUTIDE"]), p("RYBELSUS", ["Oral"], ["SEMAGLUTIDE"], "Approved"), p("XULTOPHY", ["Subcutaneous"], ["INSULIN DEGLUDEC", "LIRAGLUTIDE"])];

describe("Health Canada DPD products", () => {
  it("matches ingredients exactly and the route group", () => {
    expect(caProductsFor(["Semaglutide"], "injectable", list).map((x) => x.brand)).toEqual(["OZEMPIC"]);
    expect(caProductsFor(["Semaglutide"], "oral", list).map((x) => x.brand)).toEqual(["RYBELSUS"]);
    expect(caProductsFor(["Semaglutide"], null, list)).toHaveLength(2);
  });
  it("marketed status", () => {
    expect(list.map(isMarketed)).toEqual([true, false, true]);
  });
});
