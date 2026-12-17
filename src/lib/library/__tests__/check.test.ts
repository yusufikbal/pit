import { describe, expect, it } from "vitest";
import type { EuProtection } from "../../ema/medicines";
import { checkRecord, EPO_NOT_FOUND, spcEnd } from "../check";
import { moleculeInfo, patentTypeMap } from "../entry";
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

  it("an SPC application on record counts as granted: the term alone is then an error", () => {
    const pending = [{ country: "FR", state: "pending", grantedOn: null, filedOn: "2024-12-01", endedOn: null, product: null, expires: null }] as DrugRegionPatents["spc"];
    const issues = checkRecord({
      record: base({ eu: { molecule: date("2027-03-01"), dataProtection: date("2032-08-19") } }),
      today,
      family: [fam("EP1000001B1", "2007-03-01", { spc: pending }), fam("EP2000002B1", "2015-06-10")],
      ema: ema("2024-08-19"),
      mriFirst: null,
    }).issues;
    expect(issues[0]).toMatchObject({ severity: "error", region: "EU" });
    expect(issues[0].message).toMatch(/01\.03\.2032.*applied for in FR \(counted as granted\)/);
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
    // Case 11: orphan exclusivity does not replace data protection. A plain library date is still checked against 8 years…
    const plain = run(base({ eu: { molecule: date("2032-03-01"), dataProtection: date("2034-08-19") } }), { ema: ema("2024-08-19", true) });
    expect(plain[0]).toMatchObject({ field: "Data protection" });
    // …and a value the library marks as orphan is checked against the orphan exclusivity.
    const marked = run(base({ eu: { molecule: date("2032-03-01"), dataProtection: date("2034-08-19", "orphan") } }), { ema: ema("2024-08-19", true) });
    expect(marked).toEqual([]);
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
  // Cariprazine as in the library: only the molecule date (EU 2029), no molecule patent number.
  // EP2317852 ("Solid oral dosage form") claims a formulation and also ends in 2029.
  const cariprazine = (patents: LibraryPatent[]): LibraryRecord =>
    base({
      title: "Cariprazine",
      ingredients: ["Cariprazine"],
      tr: { molecule: date("2024-08-02"), dataProtection: empty },
      eu: { molecule: date("2029-07-13", "SPC"), dataProtection: date("2025-07-13") },
      patents,
    });
  const formulation = patent("EP2317852B1", "2029-07-13", "Solid oral dosage form");
  const fams = [fam("EP2317852B1", "2009-07-13"), fam("EP1663996B1", "2004-08-02")];
  const types = [
    { ep: "EP2317852B1", type: "formulation" as const, publication: "EP2317852B1", claim: "A pharmaceutical formulation in a solid oral dosage form comprising …" },
    { ep: "EP1663996B1", type: "compound" as const, publication: "EP1663996B1", claim: "A compound of formula (I) …" },
  ];
  const run = (r: LibraryRecord) => checkRecord({ record: r, today, family: fams, ema: ema("2017-07-13"), mriFirst: null, types });

  it("the library names no molecule patent: PIT's own date match is not a library error", () => {
    const res = run(cariprazine([formulation]));
    expect(res.issues.filter((i) => i.field === "Molecule patent")).toEqual([]);
    expect(moleculeInfo(cariprazine([formulation]), patentTypeMap(types)).patent).toBeNull();
  });

  it("without claims PIT would match the formulation patent to the date (the reported mistake)", () => {
    expect(moleculeInfo(cariprazine([formulation])).patent?.ep).toBe("EP2317852B1");
    expect(moleculeInfo(cariprazine([formulation])).source).toBe("date");
  });

  it("a compound patent in the notes is taken by claim 1, and the dates are checked against it", () => {
    const r = cariprazine([formulation, patent("EP1663996B1", "2024", "Piperazine derivatives")]);
    const info = moleculeInfo(r, patentTypeMap(types));
    expect(info.source).not.toBe("library");
    expect(info.patent?.ep).toBe("EP1663996B1");
    // EU 13.07.2029: EP1663996 term 02.08.2024 + SPC (authorisation 13.07.2017 + 15 years, at most term + 5 years
    // = 02.08.2029). The 20-day difference is reported (case 12: no tolerance).
    const eu = run(r).issues.filter((i) => i.field === "Molecule patent");
    expect(eu).toHaveLength(1);
    expect(eu[0]).toMatchObject({ severity: "warning", region: "EU" });
    expect(eu[0].message).toMatch(/20 days/);
  });

  it("the library itself names a formulation patent as the molecule patent: a library error", () => {
    const res = run(cariprazine([patent("EP2317852B1", "2029-07-13", "Molekül patenti")]));
    const flagged = res.issues.find((i) => i.source === "EPO full text (claims)");
    expect(flagged).toMatchObject({ severity: "error", field: "Molecule patent" });
    expect(flagged!.message).toMatch(/The library names EP2317852B1 as the molecule patent, but its first claim is a formulation/);
  });
});

describe("case 12: one-week tolerance", () => {
  it("a difference of up to 7 days is not reported", () => {
    const r = base({ tr: { molecule: date("2027-03-08"), dataProtection: empty } });
    expect(checkRecord({ record: r, today, family, ema: ema("2024-08-19"), mriFirst: null }).issues.find((i) => i.region === "TR")).toBeUndefined();
  });
  it("8 days or more is reported", () => {
    const r = base({ tr: { molecule: date("2027-03-09"), dataProtection: empty } });
    const issue = checkRecord({ record: r, today, family, ema: ema("2024-08-19"), mriFirst: null }).issues.find((i) => i.region === "TR");
    expect(issue).toMatchObject({ severity: "warning" });
    expect(issue!.message).toMatch(/by 8 days\b/);
  });

  it("a hybrid medicine starts no EU data protection: a future library date is an error", () => {
    const hybrid = { reference: null, orphan: [], medicines: [], generics: 1, relying: [{ medicine: { name: "Camcevi", authorised: "2022-05-24" }, kind: "hybrid", reference: "Eligard" }] } as unknown as EuProtection;
    const issues = run(base({ eu: { molecule: date("2032-03-01", "SPC"), dataProtection: date("2030-05-24") } }), { ema: hybrid });
    expect(issues.find((i) => i.field === "Data protection")).toMatchObject({ severity: "error", region: "EU" });
  });
});
