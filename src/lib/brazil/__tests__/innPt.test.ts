import { describe, expect, it } from "vitest";
import { AnvisaDecoder, formCodes, registrationsCollector, withCmed, type BrProduct } from "../anvisa";
import type { CmedIndex } from "../cmed";
import { brInnKey, sameIngredients } from "../innPt";

describe("ANVISA's Portuguese ingredient names", () => {
  // Names as written in DADOS_ABERTOS_MEDICAMENTOS.csv.
  it.each([
    ["tiotropium bromide", "brometo de tiotrópio monoidratado"], ["zoledronic acid", "ácido zoledrônico monoidratado"], ["alendronate sodium", "alendronato de sódio"],
    ["risankizumab", "risanquizumabe"], ["amlodipine besylate", "besilato de anlodipino"], ["epoetin alfa", "alfaepoetina"], ["everolimus", "everolimo"],
    ["simvastatin", "sinvastatina"], ["spironolactone", "espironolactona"], ["iron sucrose", "sacarato de hidróxido férrico"], ["etrasimod", "etrasimode arginina"],
    ["upadacitinib", "upadacitinibe hemi-hidratado"], ["mometasone furoate", "furoato de mometasona monoidratado"], ["sodium chloride", "cloreto de sódio"], ["sugammadex", "sugamadex sódico"],
  ])("%s = %s", (en, pt) => expect(brInnKey(en)).toBe(brInnKey(pt)));

  it("keeps different substances apart", () => {
    for (const [a, b] of [["sodium acetate", "acetato de potássio"], ["sodium chloride", "cloreto de potássio"], ["efalizumab", "ibalizumabe"], ["nilotinib", "neratinibe"], ["zoledronic acid", "alendronato de sódio"]])
      expect(brInnKey(a)).not.toBe(brInnKey(b));
  });

  it("combinations: every substance, salt forms of one counted once", () => {
    expect(sameIngredients(["mometasone furoate", "olopatadine hydrochloride"], ["cloridrato de olopatadina", "furoato de mometasona monoidratado"])).toBe(true);
    expect(sameIngredients(["tiotropium"], ["brometo de tiotrópio", "brometo de tiotrópio monoidratado"])).toBe(true);
    expect(sameIngredients(["sacubitril", "valsartan"], ["sacubitril valsartana sódica hidratada"])).toBe(true);
    expect(sameIngredients(["valsartan"], ["valsartana", "hidroclorotiazida"])).toBe(false);
  });
});

describe("ANVISA files", () => {
  it("reads UTF-8 and Latin-1, also when the first bytes are plain ASCII", () => {
    const read = (enc: "utf8" | "latin1") => {
      const d = new AnvisaDecoder();
      const b = Buffer.from("REGISTRO;Biológico;SOLUÇÃO", enc);
      return d.decode(b.subarray(0, 9)) + d.decode(b.subarray(9, 16)) + d.decode(b.subarray(16)) + d.decode();
    };
    expect(read("utf8")).toBe("REGISTRO;Biológico;SOLUÇÃO");
    expect(read("latin1")).toBe("REGISTRO;Biológico;SOLUÇÃO");
  });

  it("registrations: active registered medicines only; changed columns stop the run", () => {
    const c = registrationsCollector();
    c.row(["\uFEFFNU_REGISTRO_PRODUTO", "DS_REFERENCIA", "CO_FORMA_FISICA", "VALIDADE_SITUACAO", "TIPO_AUTORIZACAO", "DATA_ULTIMA_ATUALIZACAO"]);
    c.row(["100330114", "ELOCOM", "87", "Ativo", "REGISTRADO", "24/12/2026 03:10:00"]);
    c.row(["29005", "", "76, 356", "Ativo", "REGISTRADO", "23/12/2026"]);
    c.row(["100330115", "ELOCOM", "87", "Inativo", "REGISTRADO", ""]);
    c.row(["100330116", "ELOCOM", "87", "Ativo", "NOTIFICADO", ""]);
    expect(c.out).toEqual({ asOf: "2026-12-24", regs: { "100330114": ["ELOCOM", "87"], "000029005": ["", "76,356"] } });
    expect(() => registrationsCollector().row(["A", "B"])).toThrow(/columns changed/);
  });

  it("form of a registration without a price: from ANVISA's form code, learned from priced ones", () => {
    const e = (g: "nasal" | "oral") => ({ type: "Novo", presentations: ["x"], groups: [g] });
    const index: CmedIndex = { "100000001": e("nasal"), "100000002": e("nasal"), "100000003": e("nasal"), "100000004": e("oral"), "100000005": e("oral") };
    const regs = { asOf: "2026-12-24", regs: { "100000001": ["", "952"], "100000002": ["", "952"], "100000003": ["NASONEX", "952"], "100000004": ["", "76"], "100000005": ["", "76"], "110130304": ["MEDICAMENTO DE REFERÊNCIA", "952"], "110130305": ["", "952,76"] } as Record<string, [string, string]> };
    expect([...formCodes(regs, index)]).toEqual([["952", "nasal"]]); // two registrations are too few for 76
    const p = (registration: string): BrProduct => ({ name: registration, registration, category: "Novo", date: null, holder: null, active: true, inn: ["x"] });
    const out = withCmed([p("110130304"), p("110130305"), p("100000003")], index, null, regs).products;
    expect(out[0]).toMatchObject({ groups: ["nasal"], formBasis: "code", reference: "self" });
    expect(out[1].groups).toBeUndefined();
    expect(out[2]).toMatchObject({ reference: "NASONEX", presentations: ["x"] });
    expect(withCmed([p("110130304")], index, "oral", regs).products).toHaveLength(0);
    // No price and no code: the form of the reference product.
    const copy = { asOf: null, regs: { "100000009": ["NASONEX", ""] } as Record<string, [string, string]> };
    const both = withCmed([{ ...p("100000003"), name: "NASONEX" }, p("100000009")], index, "oral", copy);
    expect(both.excluded.at(-1)).toMatchObject({ groups: ["nasal"], formBasis: "reference" });
  });
});
