import { beforeEach, describe, expect, it, vi } from "vitest";
import { EpoError } from "../../epo/errors";

const asked: string[] = [];
let available: Record<string, string> = {};
vi.mock("../../services/claimsService", () => ({
  getClaims: async (num: { number: string }, kind: string) => {
    asked.push(`EP${num.number}${kind}`);
    const text = available[`EP${num.number}${kind}`];
    if (!text) throw new EpoError("CLAIMS_NOT_AVAILABLE", "No claims.", 404);
    return { publicationNumber: `EP${num.number}${kind}`, kind, set: { lang: "EN", claims: [{ number: 1, text, refersTo: [], independent: true }], images: [] } };
  },
}));
const { getPatentType } = await import("../patentTypeService");

beforeEach(() => {
  asked.length = 0;
  available = {};
});

describe("patent type service", () => {
  it("reads the granted claims first, then the application", async () => {
    available = { EP1663996A1: "A compound of formula (I) …" };
    const t = await getPatentType("EP1663996");
    expect(t).toMatchObject({ type: "compound", publication: "EP1663996A1" });
    expect(asked).toEqual(["EP1663996B1", "EP1663996B2", "EP1663996A1"]);
  });

  it("the kind written in the library is tried first", async () => {
    available = { EP2317852B1: "A pharmaceutical formulation in a solid oral dosage form comprising …" };
    expect((await getPatentType("EP2317852B1")).type).toBe("formulation");
    expect(asked).toEqual(["EP2317852B1"]);
  });

  it("no full text: an answer (kept like any other), not an error; at most three requests", async () => {
    const t = await getPatentType("EP9999999B1");
    expect(t).toMatchObject({ type: "unknown", note: "The EPO has no full-text claims for this patent." });
    expect(asked).toHaveLength(3);
  });
});
