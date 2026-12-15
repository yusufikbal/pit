import { describe, expect, it } from "vitest";
import type { EuProtection } from "../../ema/medicines";
import { checkRecord, EPO_NOT_FOUND, spcEnd } from "../check";
import type { LibraryPatent, LibraryRecord, ProtectionValue } from "../model";
import type { DrugRegionPatents } from "../regions";

const date = (d: string, note: string | null = null): ProtectionValue => ({ kind: "date", date: d, note, marked: false, raw: d });
const empty: ProtectionValue = { kind: "empty", date: null, note: null, marked: false, raw: "" };
const patent = (ep: string, end: string, subject: string, extra: Partial<LibraryPatent> = {}): LibraryPatent => ({
  ep,
  tr: null,
  wo: null,
  tr_validity: "validated",
  expiry: { text: end, year: Number(end.slice(0, 4)), date: end.length > 4 ? end : null, tr: null, eu: null, spc: false },
  flag: null,
  subject,
  line: `${ep} (${end}): ${subject}`,
  ...extra,
});
const fam = (ep: string, epFiling: string | null, extra: Partial<DrugRegionPatents> = {}): DrugRegionPatents => ({
  ep,
  us: [],
  canada: [],
  latin: [],
  pct: null,
  epFiling,
  spc: [],
  error: null,
  ...extra,
});
const ema = (authorised: string, orphan = false) =>
  ({
    reference: { name: "Brand", authorised, orphan },
    orphan: orphan ? [{ medicine: { name: "Brand", authorised, orphan }, end: authorised.replace(/^(\d{4})/, (y) => String(Number(y) + 10)) }] : [],
  }) as unknown as EuProtection;

const base = (over: Partial<LibraryRecord> = {}): LibraryRecord => ({
  id: "x",
  title: "Resmetirom",
  ingredients: ["Resmetirom"],
  aliases: [],
  tr: { molecule: date("2027-03-01"), dataProtection: empty },
  eu: { molecule: date("2032-03-01", "SPC"), dataProtection: date("2032-08-19") },
  earliestLaunch: empty,
  patents: [patent("EP1000001B1", "2027", "API"), patent("EP2000002B1", "2035", "Formülasyon")],
  remarks: [],
  notes: "",
  reportTypes: [],
  reportDate: null,
  row: 7,
  ...over,
});
// EP1000001 filed 2007-03-01: term 2027-03-01, SPC at most 2032-03-01. First EU authorisation 2024-08-19.
const family = [fam("EP1000001B1", "2007-03-01"), fam("EP2000002B1", "2015-06-10")];
const today = "2026-12-14";
const run = (r: LibraryRecord, extra: Partial<Parameters<typeof checkRecord>[0]> = {}) =>
  checkRecord({ record: r, today, family, ema: ema("2024-08-19"), mriFirst: null, ...extra }).issues;

describe("library check", () => {
  it("SPC end: first authorisation + 15 years, at most term + 5 years; the term when none is possible", () => {
    expect(spcEnd("2007-03-01", "2024-08-19")).toBe("2032-03-01");
    expect(spcEnd("2007-03-01", "2015-01-01")).toBe("2030-01-01");
    expect(spcEnd("2007-03-01", "2010-01-01")).toBe("2027-03-01");
  });

  it("a record that agrees with the official data has no issues", () => {
    expect(run(base())).toEqual([]);
  });

  it("flags a wrong EU molecule-patent year", () => {
    const issues = run(base({ eu: { molecule: date("2034-03-01", "SPC"), dataProtection: date("2032-08-19") } }));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ severity: "error", region: "EU", field: "Molecule patent" });
    expect(issues[0].message).toMatch(/later than any SPC/);
  });

  it("an SPC end past authorisation + 15 years is an error; the paediatric 6 months are allowed", () => {
    const late = run(base({ eu: { molecule: date("2031-06-01"), dataProtection: date("2032-08-19") } }), { ema: ema("2015-06-01") });
    // authorisation 2015-06-01 + 15 = 2030-06-01: 2031-06-01 is past that and past the paediatric 6 months.
    expect(late.find((i) => i.field === "Molecule patent")).toMatchObject({ severity: "error", region: "EU" });
    const paed = run(base({ eu: { molecule: date("2030-12-01"), dataProtection: date("2023-06-01") } }), { ema: ema("2015-06-01") });
    expect(paed).toEqual([]);
  });

  it("warns when the library gives only the term although an SPC can run longer", () => {
    const issues = run(base({ eu: { molecule: date("2027-03-01"), dataProtection: date("2032-08-19") } }));
    expect(issues[0]).toMatchObject({ severity: "warning", region: "EU" });
    expect(issues[0].message).toMatch(/SPC can run until 01\.03\.2032/);
  });

  it("no SPC when the authorisation came less than 5 years after filing", () => {
    const issues = run(base({ eu: { molecule: date("2029-03-01", "SPC"), dataProtection: date("2018-01-01") } }), { ema: ema("2010-01-01") });
    expect(issues.find((i) => i.field === "Molecule patent")).toMatchObject({ severity: "error" });
  });

  it("TR molecule date is the term (no SPC in Türkiye); TR later than EU is an error", () => {
    const wrongYear = run(base({ tr: { molecule: date("2029-03-01"), dataProtection: empty } }));
    expect(wrongYear.find((i) => i.region === "TR" && i.message.includes("Türkiye has no SPC"))).toMatchObject({ severity: "error" });
    const later = run(base({ tr: { molecule: date("2033-03-01"), dataProtection: empty } }));
    expect(later.some((i) => i.source === "Library (internal check)")).toBe(true);
  });

  it("EU data protection: 8 years from the first authorisation, 10 for an orphan medicine", () => {
    const tenYears = run(base({ eu: { molecule: date("2032-03-01"), dataProtection: date("2034-08-19") } }));
    expect(tenYears[0]).toMatchObject({ severity: "error", field: "Data protection" });
    expect(tenYears[0].official).toMatch(/19\.08\.2032/);
    const orphan = run(base({ eu: { molecule: date("2032-03-01"), dataProtection: date("2034-08-19") } }), { ema: ema("2024-08-19", true) });
    expect(orphan).toEqual([]);
  });

  it("other patents: written end against filing + 20 years; SPC noted allows later", () => {
    const wrong = run(base({ patents: [patent("EP1000001B1", "2027", "API"), patent("EP2000002B1", "2037", "Formülasyon")] }));
    expect(wrong[0]).toMatchObject({ severity: "error", field: "EP2000002B1" });
    const spc = patent("EP2000002B1", "2037", "Formülasyon");
    spc.expiry.spc = true;
    expect(run(base({ patents: [patent("EP1000001B1", "2027", "API"), spc] }))).toEqual([]);
  });

  it("an EP number the EPO does not know is an error; an unreachable EPO is not", () => {
    const r = base();
    const res = checkRecord({
      record: r,
      today,
      family: [fam("EP1000001B1", "2007-03-01"), fam("EP2000002B1", null, { error: EPO_NOT_FOUND })],
      ema: ema("2024-08-19"),
      mriFirst: null,
    });
    expect(res.issues).toHaveLength(1);
    expect(res.issues[0]).toMatchObject({ severity: "error", field: "EP2000002B1", official: "Not found at the EPO" });
    const down = checkRecord({
      record: r,
      today,
      family: [fam("EP1000001B1", "2007-03-01"), fam("EP2000002B1", null, { error: "Not retrieved." })],
      ema: ema("2024-08-19"),
      mriFirst: null,
    });
    expect(down.issues).toEqual([]);
    expect(down.unchecked).toEqual(["EP2000002B1: Not retrieved."]);
  });
});

describe("library check: separate TR / EU ends", () => {
  it("a later EU end written next to the TR end counts as an SPC", () => {
    const split = patent("EP2000002B1", "2037", "Formülasyon");
    split.expiry = { ...split.expiry, text: "TR: 2035, EU: 2037", tr: "2035", eu: "2037", year: 2037 };
    const issues = checkRecord({ record: base({ patents: [patent("EP1000001B1", "2027", "API"), split] }), today, family, ema: ema("2024-08-19"), mriFirst: null }).issues;
    expect(issues).toEqual([]);
  });
});

describe("library check: molecule patent by claim 1", () => {
  // Cariprazine: EP1663996 claims the compound (filed 2004); EP2317852 claims a formulation (filed 2009).
  // Both end around 2029 in the EU, so the library date alone points at the wrong one.
  const cariprazine = (): LibraryRecord =>
    base({
      title: "Cariprazine",
      ingredients: ["Cariprazine"],
      tr: { molecule: date("2024-08-02"), dataProtection: empty },
      eu: { molecule: date("2029-07-13", "SPC"), dataProtection: date("2025-07-13") },
      patents: [patent("EP2317852B1", "2029-07-13", "Formulation"), patent("EP1663996B1", "2024", "Piperazine derivatives")],
    });
  const fams = [fam("EP2317852B1", "2009-07-13"), fam("EP1663996B1", "2004-08-02")];
  const types = [
    { ep: "EP2317852B1", type: "formulation" as const, publication: "EP2317852B1", claim: "A pharmaceutical formulation comprising trans-4-{2-[4-(2,3-dichlorophenyl)-piperazin-1-yl]-ethyl} …" },
    { ep: "EP1663996B1", type: "compound" as const, publication: "EP1663996B1", claim: "A compound of formula (I) …" },
  ];

  it("without claims, the date picks the formulation patent (the reported error)", () => {
    const issues = checkRecord({ record: cariprazine(), today, family: fams, ema: ema("2017-07-13"), mriFirst: null }).issues;
    expect(issues.some((i) => i.source.includes("EP2317852B1"))).toBe(true);
  });

  it("with claim 1, the formulation patent is set aside and the compound patent is checked", () => {
    const res = checkRecord({ record: cariprazine(), today, family: fams, ema: ema("2017-07-13"), mriFirst: null, types });
    const flagged = res.issues.find((i) => i.source === "EPO full text (claims)");
    expect(flagged).toMatchObject({ severity: "error", field: "Molecule patent" });
    expect(flagged!.message).toMatch(/EP2317852B1 is not the molecule patent: its first claim is a formulation\. The molecule patent is EP1663996B1/);
    // The EU date 13.07.2029 fits EP1663996: term 02.08.2024, SPC to authorisation + 15 years at most term + 5 years.
    expect(res.issues.filter((i) => i.field === "Molecule patent" && i.region === "EU")).toEqual([]);
  });

  it("no compound patent in the library: says so", () => {
    const r = cariprazine();
    r.patents = r.patents.slice(0, 1);
    const res = checkRecord({ record: r, today, family: fams.slice(0, 1), ema: ema("2017-07-13"), mriFirst: null, types: types.slice(0, 1) });
    expect(res.issues[0].message).toMatch(/No patent in the library claims the compound/);
  });
});
