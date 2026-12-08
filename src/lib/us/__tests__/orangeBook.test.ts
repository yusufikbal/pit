import { describe, expect, it } from "vitest";
import sample from "../__fixtures__/orangebook-dolutegravir-lamivudine.json";
import { buildUsResult, exclusivityLabel, orangeBookQuery, type ObRecord } from "../orangeBook";

const records = sample.results as unknown as ObRecord[];

describe("FDA Orange Book", () => {
  it("keeps only products with exactly the medicine's ingredients", () => {
    const r = buildUsResult(["Dolutegravir", "Lamivudine"], records, "2026-12-08");
    expect(r.products.map((p) => p.brand)).toEqual(["Dovato"]);
    expect(r.products[0]).toMatchObject({ application: "NDA 211994", approval: "2019-04-08" });
    const triple = buildUsResult(["abacavir", "dolutegravir", "lamivudine"], records, null);
    expect(triple.products.map((p) => p.brand).sort()).toEqual(["Triumeq", "Triumeq Pd"]);
  });

  it("merges *PED listings into the patent and flags molecule patents", () => {
    const r = buildUsResult(["dolutegravir", "lamivudine"], records, null);
    const p = r.patents.find((x) => x.number === "8129385")!;
    expect(p).toMatchObject({ expires: "2027-10-05", ped: "2028-04-05", substance: true });
    expect(r.patents.some((x) => x.number.includes("*"))).toBe(false);
  });

  it("labels exclusivity codes", () => {
    expect(exclusivityLabel("NCE")).toBe("New chemical entity");
    expect(exclusivityLabel("M-294")).toBe("Other");
    expect(exclusivityLabel("ODE-123")).toBe("Orphan drug");
  });

  it("builds the openFDA query", () => {
    expect(orangeBookQuery(["dolutegravir", "lamivudine"])).toBe('products.active_ingredients.name:"DOLUTEGRAVIR" AND products.active_ingredients.name:"LAMIVUDINE"');
  });
});
