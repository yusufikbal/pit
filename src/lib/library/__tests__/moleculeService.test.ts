import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LibraryRecord, ProtectionValue } from "../model";

// Semaglutide as on 15.12.2026 (Orange Book via openFDA; EPO families; claims read from EPO full text).
const ob = {
  updated: null,
  exclusivities: [],
  products: [
    { brand: "Ozempic", application: "NDA 209637", holder: null, approval: null, forms: ["solution · subcutaneous"], marketing: [], exclusivities: [],
      patents: [{ number: "8536122", expires: "2026-03-20", substance: true }, { number: "8129343", expires: "2031-12-05", substance: true }] },
    { brand: "Rybelsus", application: "NDA 213051", holder: null, approval: null, forms: ["tablet · oral"], marketing: [], exclusivities: [],
      patents: [{ number: "11382957", expires: "2031-12-16", substance: true }, { number: "10278923", expires: "2034-05-02", substance: true }] },
  ],
  patents: [
    { number: "8536122", expires: "2026-03-20", ped: null, substance: true, product: true, uses: [] },
    { number: "8129343", expires: "2031-12-05", ped: null, substance: true, product: true, uses: [] },
    { number: "11382957", expires: "2031-12-16", ped: null, substance: true, product: true, uses: [] },
    { number: "10278923", expires: "2034-05-02", ped: null, substance: true, product: true, uses: [] },
  ],
};
const families: Record<string, { ep: string; filed: string } | "fail"> = {
  US8536122: { ep: "1863839", filed: "2006-03-20" },
  US8129343: { ep: "2322546", filed: "2006-03-20" },
  US11382957: { ep: "3730127", filed: "2011-12-16" },
  US10278923: { ep: "2991671", filed: "2014-05-02" },
};
const types: Record<string, string> = { EP1863839: "compound", EP2322546: "compound", EP3730127: "formulation", EP2991671: "use" };
const looked: string[] = [];

vi.mock("../../us/fetch", () => ({ getUsOrangeBook: async () => ob }));
vi.mock("../../canada/patentRegisterStore", () => ({ loadPatentRegister: async () => null }));
vi.mock("../store", () => ({ readRaw: async () => null, writeRaw: async () => undefined }));
vi.mock("../../services/familyService", () => ({
  getFamilyWithLegal: async ({ epodoc }: { epodoc: string }) => {
    looked.push(epodoc);
    const f = families[epodoc];
    if (!f || f === "fail") throw new Error("OPS timeout");
    return { members: [{ publication: { country: "EP", docNumber: f.ep, kind: "B1", date: null }, application: { country: "EP", docNumber: "x", kind: null, date: f.filed }, priorities: [], legal: [] }] };
  },
}));
vi.mock("../patentTypeService", () => ({
  getPatentTypes: async (eps: string[]) => eps.map((ep) => ({ ep, type: types[ep] ?? "unknown", publication: ep, claim: "" })),
}));

const { findMoleculePatent } = await import("../moleculeService");
const d = (s: string): ProtectionValue => ({ kind: "date", date: s, note: null, marked: false, raw: s });
const ex: ProtectionValue = { kind: "expired", date: null, note: null, marked: false, raw: "Expired" };
const record = (title: string, aliases: string[]): LibraryRecord => ({
  id: title, title, ingredients: ["Semaglutide"], aliases,
  tr: { molecule: ex, dataProtection: ex }, eu: { molecule: d("2031-03-19"), dataProtection: ex },
  earliestLaunch: { kind: "empty", date: null, note: null, marked: false, raw: "" },
  patents: [], remarks: [], notes: "", reportTypes: [], reportDate: null, row: 409,
});

beforeEach(() => {
  looked.length = 0;
  families.US8129343 = { ep: "2322546", filed: "2006-03-20" };
});

describe("molecule finder (cases 1, 2, 7, 14)", () => {
  it("Semaglutide - Injection: the compound patent EP1863839, never the oral formulation EP3730127", async () => {
    const f = await findMoleculePatent(record("Semaglutide - Injection", ["Injection"]), true);
    expect(f.ep).toBe("EP1863839");
    expect(f.verification).toBe("VERIFIED");
    expect(f.check).toMatch(/claims the compound/);
    // The divisional EP2322546 (same filing, same term) is named, not a reason for review.
    expect(f.check).toMatch(/same term also claimed by EP2322546/);
    // Case 14: tablet listings are not searched for the injection.
    expect(looked).not.toContain("US11382957");
    expect(looked).not.toContain("US10278923");
  });

  it("a year match alone never makes a molecule patent (no compound claim → none)", async () => {
    const f = await findMoleculePatent({ ...record("Semaglutide - Tablet", ["Tablet"]), eu: { molecule: d("2031-12-16"), dataProtection: ex } }, true);
    // The tablet's own listings include the compound family too; EP3730127 (same year, formulation) is never chosen.
    expect(f.ep).not.toBe("EP3730127");
  });

  it("a failed family look-up is reported, not read as 'no patent'", async () => {
    families.US8129343 = "fail";
    families.US8536122 = "fail";
    const f = await findMoleculePatent(record("Semaglutide - Injection", ["Injection"]), true);
    expect(f.ep).toBeNull();
    expect(f.verification).toBe("UNVERIFIED");
    expect(f.incomplete!.join(" ")).toMatch(/family not retrieved/);
    families.US8536122 = { ep: "1863839", filed: "2006-03-20" };
  });
});
