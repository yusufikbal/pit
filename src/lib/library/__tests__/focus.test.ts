import { describe, expect, it } from "vitest";
import { extensionCell, productCell, type FocusInput } from "../focus";

const base: FocusInput = {
  key: "EU",
  today: "2026-12-15",
  moleculeEp: "EP1863839B1",
  spcByEp: new Map(),
  familyFailed: false,
  ema: { data: null, loaded: true, failed: false },
  mri: [],
  mriFirst: null,
  us: { data: null, failed: false },
  canada: { data: null, listed: null, failed: false, asOf: null, live: true },
};

describe("focus cells", () => {
  it("EU SPC: granted countries of the molecule patent, latest expiry", () => {
    const spc = new Map([
      ["EP1863839", [
        { country: "DE", state: "granted" as const, grantedOn: null, endedOn: null, product: null, expires: "2031-03-20" },
        { country: "FR", state: "granted" as const, grantedOn: null, endedOn: null, product: null, expires: "2031-03-21" },
      ]],
      ["EP9999999", [{ country: "IT", state: "granted" as const, grantedOn: null, endedOn: null, product: null, expires: "2035-01-01" }]],
    ]);
    const c = extensionCell({ ...base, spcByEp: spc });
    expect(c.main).toBe("SPC granted · 2 countries");
    expect(c.sub).toBe("until 21.03.2031");
  });
  it("EU SPC: none recorded, not loaded, no molecule patent", () => {
    expect(extensionCell(base).main).toBe("None on record");
    expect(extensionCell({ ...base, spcByEp: null }).main).toBe("Loading…");
    expect(extensionCell({ ...base, moleculeEp: null }).main).toBe("Molecule patent not identified");
    expect(extensionCell({ ...base, familyFailed: true }).main).toBe("Source unavailable");
  });
  it("Türkiye and Latin America never invent a value", () => {
    expect(extensionCell({ ...base, key: "TR" }).main).toBe("No SPC system");
    expect(productCell({ ...base, key: "TR" }).main).toBe("No source");
    expect(productCell({ ...base, key: "LA-BR" }).main).toBe("No source");
  });
  it("US product: reference products only, generics counted", () => {
    const us = {
      updated: null,
      patents: [],
      exclusivities: [],
      products: [
        { brand: "OZEMPIC", application: "NDA 209637", holder: null, approval: "2017-12-05", forms: [], marketing: ["Prescription"], patents: [], exclusivities: [] },
        { brand: "SEMAGLUTIDE", application: "ANDA 123456", holder: null, approval: "2025-01-01", forms: [], marketing: [], patents: [], exclusivities: [] },
      ],
    };
    const c = productCell({ ...base, key: "US", us: { data: us, failed: false } });
    expect(c.main).toBe("Approved 05.12.2017");
    expect(c.sub).toBe("OZEMPIC · 1 generic");
  });
  it("EU product: no EMA or MRI authorisation → not found", () => {
    expect(productCell(base).main).toBe("Not found");
  });

  it("Brazil: no term extension; products with validity, reference and form", () => {
    expect(extensionCell({ ...base, key: "LA-BR" }).main).toBe("None");
    const product = { name: "MOMATE", category: "Similar", registration: "1", date: "2010-08-02", holder: "X", active: true, inn: ["furoato de mometasona"], expires: "2030-08", reference: "NASONEX", groups: ["nasal" as const], formBasis: "code" as const };
    const c = productCell({ ...base, key: "LA-BR", br: { data: { asOf: "2026-12-24", source: "live", products: [product], cmed: { asOf: null, source: "live" }, form: "nasal", excluded: [] }, failed: false } });
    expect(c.main).toBe("Registered 02.08.2010");
    expect(c.detail.find(([k]) => k === "First registered")![1]).toContain("registration valid to 08.2030 · reference: NASONEX · nasal (ANVISA form code)");
  });
});
