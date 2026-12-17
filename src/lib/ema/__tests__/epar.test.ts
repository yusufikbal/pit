import { describe, expect, it } from "vitest";
import { parseEparType } from "../epar";
import { euProtection, type EmaData } from "../medicines";
import { innKey } from "../../inn";
import { sameIngredient } from "../../library/search";

// Sentences as on the Camcevi EPAR overview (ema.europa.eu, read 17.12.2026).
const CAMCEVI =
  "<p>Camcevi is a &lsquo;hybrid medicine&rsquo;. This means that it is similar to a &lsquo;reference medicine&rsquo; containing the same active substance but has a different formulation. The reference medicine for Camcevi is Eligard. Camcevi is available as a ready-to-use medicine</p>";

describe("EPAR legal type", () => {
  it("reads hybrid and the reference medicine; a full application has none", () => {
    expect(parseEparType(CAMCEVI, "u")).toMatchObject({ kind: "hybrid", reference: "Eligard" });
    expect(parseEparType("<p>Oczyesa is a medicine used to treat acromegaly.</p>", "u")).toMatchObject({ kind: "full", reference: null });
    expect(parseEparType("<p>X is a ‘generic medicine’. The reference medicine for X is Ozempic.</p>", "u")).toMatchObject({ kind: "generic", reference: "Ozempic" });
  });

  it("a hybrid is never the reference: no data protection is calculated from it", () => {
    const data: EmaData = {
      generated: null,
      medicines: [{ name: "Camcevi", inn: ["leuprorelin"], status: "Authorised", generic: false, biosimilar: false, orphan: false, authorised: "2022-05-24", ended: null, holder: "Accord", url: "u" }],
    };
    const plain = euProtection(["Leuprolid"], data)!;
    expect(plain.reference?.name).toBe("Camcevi");
    const p = euProtection(["Leuprolid"], data, { Camcevi: { kind: "hybrid", reference: "Eligard" } })!;
    expect(p.reference).toBeNull();
    expect(p.dataExclusivityEnd).toBeNull();
    expect(p.relying?.[0]).toMatchObject({ kind: "hybrid", reference: "Eligard" });
  });
});

describe("other names of the same substance", () => {
  it("US / national names and library misspellings meet the EU name", () => {
    expect(sameIngredient("Leuprolid", "leuprorelin")).toBe(true);
    expect(innKey("Leuprolid")).toBe(innKey("leuprorelin asetat"));
    expect(sameIngredient("Albuterol", "salbutamol")).toBe(true);
    expect(sameIngredient("Etrosimod", "etrasimod")).toBe(true);
    expect(sameIngredient("Levacetylleucine", "L-acetylleucine")).toBe(true);
    expect(innKey("Ferric Citarte")).toBe(innKey("ferric citrate coordination complex"));
    expect(sameIngredient("Ferric Citrate", "ferric maltol")).toBe(false);
  });
});
