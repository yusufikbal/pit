import { describe, expect, it } from "vitest";
import { genericEntry, moleculePatent, verificationOf } from "../entry";
import type { LibraryPatent, LibraryRecord, ProtectionValue } from "../model";

const date = (d: string, note: string | null = null): ProtectionValue => ({ kind: "date", date: d, note, marked: false, raw: d });
const none: ProtectionValue = { kind: "expired", date: null, note: null, marked: false, raw: "Expired" };
const patent = (ep: string, end: string, subject: string, extra: Partial<LibraryPatent> = {}): LibraryPatent => ({
  ep,
  tr: null,
  wo: null,
  tr_validity: "validated",
  expiry: { text: end, year: Number(end.slice(0, 4)), date: end.length > 4 ? end : null, tr: null, eu: null, spc: false },
  flag: null,
  subject,
  line: "",
  ...extra,
});

const record: LibraryRecord = {
  id: "x",
  title: "Dolutegravir",
  ingredients: ["Dolutegravir"],
  aliases: [],
  tr: { molecule: date("2031-01-24"), dataProtection: none },
  eu: { molecule: date("2034-07-01", "SPC"), dataProtection: date("2027-07-01") },
  earliestLaunch: { kind: "empty", date: null, note: null, marked: false, raw: "" },
  patents: [
    patent("EP2376080B1", "2029", "API"),
    patent("EP3494972B1", "2031", "Kombinasyon", { flag: "revoked-appeal" }),
    patent("EP3694522B1", "2038", "Formülasyon", { tr_validity: "invalid" }),
    patent("EP9999999B1", "2040", "Use", { flag: "revoked" }),
  ],
  remarks: [],
  notes: "",
  reportTypes: [],
  reportDate: null,
  row: 2,
};

describe("generic entry", () => {
  it("finds the molecule patent by its subject", () => {
    expect(moleculePatent(record)?.ep).toBe("EP2376080B1");
  });

  it("best case = later of molecule patent and data protection; worst case = latest restrictive patent", () => {
    const rows = genericEntry({ record, today: "2026-12-08" });
    const tr = rows.find((r) => r.key === "TR")!;
    expect(tr.molecule).toMatchObject({ state: "date", date: "2031-01-24" });
    expect(tr.dataProtection.state).toBe("ended");
    expect(tr.best).toEqual({ date: "2031-01-24", reason: "Molecule patent" });
    // EP3694522 is not valid in TR; EP3494972 (revoked, under appeal) still counts.
    expect(tr.worst.date).toBe("2031");
    expect(tr.worst.reason).toContain("EP3494972B1");

    const eu = rows.find((r) => r.key === "EU")!;
    expect(eu.best).toEqual({ date: "2034-07-01", reason: "Molecule patent" });
    // A finally revoked patent (EP9999999) does not count.
    expect(eu.worst).toMatchObject({ date: "2038" });
    expect(eu.worst.reason).toContain("EP3694522B1");
  });

  it("without a library date, EU data protection = first EU authorisation + 8 years (EMA or MRI, earliest)", () => {
    const base = { record: { ...record, eu: { molecule: date("2025-01-01"), dataProtection: { ...none, kind: "empty" as const } } }, today: "2026-12-08" };
    const ema = { reference: { name: "Dovato", authorised: "2019-07-01" } as never, dataExclusivityEnd: null, marketProtectionEnd: null, marketProtectionMaxEnd: null, orphan: [], medicines: [], generics: 0 };
    const eu1 = genericEntry({ ...base, ema }).find((r) => r.key === "EU")!;
    expect(eu1.dataProtection).toEqual({ state: "date", date: "2027-07-01", source: "EMA: Dovato 01.07.2019 + 8 years" });
    // Case 11: market protection (10 years) decides when a generic may be marketed; data protection stays its own value.
    expect(eu1.marketProtection).toMatchObject({ state: "date", date: "2029-07-01" });
    expect(eu1.best).toEqual({ date: "2029-07-01", reason: "Market protection" });
    const eu2 = genericEntry({ ...base, ema, mriFirst: { date: "2018-03-01", name: "Product X (DCP)" } }).find((r) => r.key === "EU")!;
    expect(eu2.dataProtection.date).toBe("2026-03-01");
  });

  it("US: substance patent and NCE exclusivity, never paediatric", () => {
    const us = {
      updated: null,
      products: [{ brand: "X" } as never],
      patents: [
        { number: "1", expires: "2027-10-05", ped: "2028-04-05", substance: true, product: false, uses: [] },
        { number: "2", expires: "2031-01-24", ped: null, substance: false, product: true, uses: [] },
      ],
      exclusivities: [
        { code: "NCE", expires: "2026-12-31" },
        { code: "PED", expires: "2029-01-01" },
      ],
    };
    // Case 2: the substance flag alone is not enough — the listing must be in the molecule patent's family.
    const usFam = (num: string) => ({
      country: "US", countryName: "United States", applicationNumber: `US ${num}`, filingDate: null,
      publications: [{ number: `US${num}B2`, kind: "B2", date: null }], relation: "direct" as const,
      status: { code: "granted", label: "Granted", tone: "positive", date: null, basis: "", verified: true },
      flags: [], lastEvent: null, events: [], termEnd: "2027-01-01", termBasis: null, office: null, espacenetUrl: "",
    });
    const family = [{ ep: "EP2376080B1", us: [usFam("1")], canada: [], latin: [], pct: null, epFiling: null, spc: [], error: null }] as never;
    const row = genericEntry({ record, today: "2026-12-08", us, family }).find((r) => r.key === "US")!;
    expect(row.molecule).toMatchObject({ state: "date", date: "2027-10-05" });
    expect(row.molecule.source).toContain("in the molecule patent's family (EP2376080B1)");
    expect(row.best).toEqual({ date: "2027-10-05", reason: "Molecule patent" });
    expect(row.worst).toMatchObject({ date: "2031-01-24" });

    // Without the family link the flagged patent is only a candidate for review — no molecule date.
    const unlinked = genericEntry({ record, today: "2026-12-08", us }).find((r) => r.key === "US")!;
    expect(unlinked.molecule.state).toBe("unknown");
    expect(unlinked.molecule.source).toMatch(/^Review: 1 Orange Book substance patent \(US 1\)/);
  });

  it("case 14: an injection record ignores tablet products and their patents", () => {
    const tablet = { brand: "Tab", application: "NDA 2", holder: null, approval: null, forms: ["tablet · oral"], marketing: [], exclusivities: [],
      patents: [{ number: "9", expires: "2034-05-02", ped: null, substance: true, product: true, uses: [] }] };
    const inj = { brand: "Inj", application: "NDA 1", holder: null, approval: null, forms: ["solution · subcutaneous"], marketing: [], exclusivities: [],
      patents: [{ number: "2", expires: "2031-01-24", ped: null, substance: false, product: true, uses: [] }] };
    const us = { updated: null, products: [inj, tablet], patents: [...inj.patents, ...tablet.patents], exclusivities: [] };
    const row = genericEntry({ record: { ...record, title: "Dolutegravir - Injection", aliases: ["Injection"] }, today: "2026-12-08", us }).find((r) => r.key === "US")!;
    expect(row.worst.reason).not.toContain("US 9");
    expect(row.worst).toMatchObject({ date: "2031-01-24" });
  });

  it("ended protections are not a market-entry conclusion", () => {
    const rows = genericEntry({
      record: { ...record, tr: { molecule: none, dataProtection: none }, patents: [] },
      today: "2026-12-08",
    });
    expect(rows.find((r) => r.key === "TR")!.best).toMatchObject({
      date: null,
      reason: "Molecule patent and regulatory protection have ended (other rights: see worst case and scenarios)",
    });
  });
});

describe("restrictive patents", () => {
  it("leaves out patents the library marks out of scope or not infringed", async () => {
    const { restrictive } = await import("../entry");
    const p = (subject: string) => patent("EP1", "2040", subject);
    expect(restrictive(p("Semaglutide pro-drug. Formülasyonumuz kapsam dışında."))).toBe(false);
    expect(restrictive(p("Kardiyovasküler olay labelda yer almadığından, ihlal yok."))).toBe(false);
    expect(restrictive(p("Ozempic 1 mg/hafta doz için ihlal var. Diğer dozlar kapsamda değil."))).toBe(true);
    expect(restrictive(p("Formulation"))).toBe(true);
    expect(restrictive(patent("EP2", "2040", "API", { flag: "revoked" }))).toBe(false);
  });
});

describe("ended vs unknown", () => {
  const empty: ProtectionValue = { kind: "empty", date: null, note: null, marked: false, raw: "" };
  it("ended protections give 'now'; missing data gives an unknown case", () => {
    const ended = genericEntry({ record: { ...record, tr: { molecule: none, dataProtection: none }, patents: [] }, today: "2026-12-08" });
    const b = ended.find((r) => r.key === "TR")!.best;
    expect(b.date).toBeNull();
    expect(b.unknown).toBeFalsy();
    const missing = genericEntry({ record: { ...record, tr: { molecule: empty, dataProtection: empty }, patents: [] }, today: "2026-12-08" });
    expect(missing.find((r) => r.key === "TR")!.best).toMatchObject({ date: null, unknown: true });
  });

  it("case 5: unstated TR status is unresolved, never a confirmed TR right", () => {
    const rows = genericEntry({
      record: {
        ...record,
        tr: { molecule: none, dataProtection: none },
        patents: [
          patent("EP5", "2039-01-01", "Formulation", { tr_validity: "unknown" }),
          patent("EP6", "2038-01-01", "Formulation", { tr_validity: "possibly" }),
        ],
      },
      today: "2026-12-08",
    });
    const tr = rows.find((r) => r.key === "TR")!;
    expect(tr.worst.date).toBeNull();
    expect(tr.pending).toMatchObject({ date: "2038-01-01", reason: "EP6 · Formulation (may be validated)" });
    expect(tr.unresolved).toEqual(["EP5 · Formulation (TR status not stated) (would end 01.01.2039)"]);
  });

  it("shows Canada only once the patent families are in", () => {
    expect(genericEntry({ record, today: "2026-12-08", family: null }).some((r) => r.key === "CA")).toBe(false);
  });
});

describe("worst case from the patent families", () => {
  const app = (country: string, num: string, code: string, termEnd: string, relation: "direct" | "related" = "direct") =>
    ({
      country,
      countryName: country === "BR" ? "Brazil" : country === "MX" ? "Mexico" : country,
      applicationNumber: `${country} ${num}`,
      filingDate: null,
      publications: [],
      relation,
      status: { code, label: code, tone: "neutral", date: null, basis: "", verified: true },
      flags: [],
      lastEvent: null,
      events: [],
      termEnd,
      office: null,
      espacenetUrl: "",
    }) as never;
  const rec = {
    ...record,
    patents: [patent("EP2376080B1", "2029", "API"), patent("EP3982971A1", "2041", "Cream formulation", { tr_validity: "possibly" })],
  };
  const fam = (ep: string, latin: unknown[], pct: { filingDate: string; deadline: string | null; priorityDate?: string } | null = null) => ({
    ep,
    us: [],
    canada: [],
    latin: latin as never[],
    pct: pct ? { wo: "WO1", priorityDate: null, ...pct } : null,
    epFiling: null,
    spc: [],
    error: null,
  });

  it("counts a pending application in the country (may still be granted)", () => {
    const rows = genericEntry({
      record: rec,
      today: "2026-12-08",
      regions: ["LA"],
      family: [fam("EP2376080B1", [app("BR", "1120150", "granted", "2031-01-01")]), fam("EP3982971A1", [app("BR", "1120210", "published", "2041-05-01")])],
    });
    const br = rows.find((r) => r.key === "LA-BR")!;
    expect(br.best).toMatchObject({ date: "2031-01-01", reason: "Molecule patent" });
    // Case 6 / 10: a pending application is a scenario of its own, not the confirmed worst case.
    expect(br.worst).toMatchObject({ date: "2031-01-01", reason: "No later confirmed restrictive patent" });
    expect(br.pending).toMatchObject({ date: "2041-05-01" });
    expect(br.pending!.reason).toContain("pending application");
  });

  it("case 9: status not determined stays unknown (unresolved), not pending", () => {
    const rows = genericEntry({
      record: rec,
      today: "2026-12-08",
      regions: ["LA"],
      family: [fam("EP2376080B1", [app("BR", "1120150", "granted", "2031-01-01")]), fam("EP3982971A1", [app("BR", "1120210", "undetermined", "2041-05-01")])],
    });
    const br = rows.find((r) => r.key === "LA-BR")!;
    expect(br.pending).toBeNull();
    expect(br.unresolved[0]).toContain("status not determined");
  });

  it("case 8: a related member (other PCT application) is not a restriction", () => {
    const rows = genericEntry({
      record: rec,
      today: "2026-12-08",
      regions: ["LA"],
      family: [fam("EP2376080B1", [app("BR", "1120150", "granted", "2031-01-01")]), fam("EP3982971A1", [app("BR", "1120221", "granted", "2041-05-01", "related")])],
    });
    const br = rows.find((r) => r.key === "LA-BR")!;
    expect(br.worst.date).toBe("2031-01-01");
    expect(br.unresolved[0]).toContain("other application: claims not compared");
  });

  it("a family without a member yet may still enter through the PCT national phase", () => {
    const rows = genericEntry({
      record: rec,
      today: "2026-12-08",
      regions: ["LA"],
      family: [
        fam("EP2376080B1", [app("BR", "1120150", "granted", "2031-01-01"), app("MX", "2015", "granted", "2031-01-01")]),
        // PCT filed 01.05.2025, priority 01.07.2024: Brazil (30 months) open until 01.01.2027.
        fam("EP3982971A1", [app("MX", "2021", "refused", "2045-05-01")], { filingDate: "2025-05-01", priorityDate: "2024-07-01", deadline: null }),
      ],
    });
    const br = rows.find((r) => r.key === "LA-BR")!;
    expect(br.worst.date).toBe("2031-01-01");
    expect(br.future?.date).toBe("2045-05-01");
    expect(br.future?.reason).toContain("until 01.01.2027");
    expect(br.future?.reason).toContain("may still enter BR");
    // In Mexico the family member was refused: it does not count, and the family is already there.
    expect(rows.find((r) => r.key === "LA-MX")!.worst.reason).toBe("No later confirmed restrictive patent");
    expect(rows.find((r) => r.key === "LA-MX")!.future).toBeNull();
  });
});

describe("combinations", () => {
  const combo = { ...record, title: "Dolutegravir + Lamivudine", ingredients: ["Dolutegravir", "Lamivudine"] };

  it("takes the combination patent as the molecule patent", async () => {
    const { moleculeInfo } = await import("../entry");
    expect(moleculeInfo(combo)).toMatchObject({ kind: "combination", label: "Combination patent", patent: { ep: "EP3494972B1" } });
    const rows = genericEntry({ record: combo, today: "2026-12-08", regions: ["TR"] });
    expect(rows[0].molecule.source).toBe("Library · combination patent EP3494972B1");
    expect(rows[0].best).toEqual({ date: "2031-01-24", reason: "Combination patent" });
  });

  it("without a combination patent: the latest component molecule patent", async () => {
    const { moleculeInfo } = await import("../entry");
    const noCombo = {
      ...combo,
      tr: { molecule: { ...none, kind: "empty" as const }, dataProtection: none },
      patents: [patent("EP3694522B1", "2038", "Formülasyon")],
    };
    expect(moleculeInfo(noCombo).kind).toBe("component");
    const dtg = { ...record, title: "Dolutegravir", ingredients: ["Dolutegravir"], tr: { molecule: date("2029-10-05"), dataProtection: none } };
    const lam = { ...record, title: "Lamivudine", ingredients: ["Lamivudine"], tr: { molecule: none, dataProtection: none }, eu: { molecule: none, dataProtection: none } };
    const rows = genericEntry({ record: noCombo, today: "2026-12-08", regions: ["TR"], components: [dtg, lam] });
    expect(rows[0].molecule).toMatchObject({ state: "date", date: "2029-10-05" });
    expect(rows[0].molecule.source).toContain("Latest component · Dolutegravir");
  });
});

describe("year-only patent ends", () => {
  it("are made exact from the EP filing date when the year matches; a later year (SPC) is kept", async () => {
    const { exactEnd } = await import("../entry");
    const filings = new Map([["EP3694522", "2018-06-01"]]);
    const p = patent("EP3694522B1", "2038", "Formülasyon");
    expect(exactEnd("2038", p, filings)).toEqual({ end: "2038-06-01", exact: true });
    expect(exactEnd("2040", p, filings)).toEqual({ end: "2040", exact: false });
    expect(exactEnd("2038", p, new Map())).toEqual({ end: "2038", exact: false });
  });

  it("the worst case then compares exact dates", () => {
    const fam = { ep: "EP3694522B1", us: [], canada: [], latin: [], pct: null, epFiling: "2018-06-01", spc: [], error: null };
    const rows = genericEntry({ record, today: "2026-12-08", regions: ["EU"], family: [fam] });
    expect(rows[0].worst).toMatchObject({ date: "2038-06-01" });
  });
});

describe("EU data protection: 8 years, orphan 10 years", () => {
  const base = { ...record, eu: { molecule: date("2025-01-01"), dataProtection: date("2027-07-01") } };
  const ema = (orphan: boolean) => ({
    reference: { name: "Voxzogo", authorised: "2021-08-26" } as never,
    dataExclusivityEnd: "2029-08-26",
    marketProtectionEnd: "2031-08-26",
    marketProtectionMaxEnd: "2032-08-26",
    orphan: orphan ? [{ medicine: { name: "Voxzogo", authorised: "2021-08-26" } as never, end: "2031-08-26" }] : [],
    medicines: [],
    generics: 0,
  });

  it("8 years from the first EU authorisation; the library value is shown when it differs", () => {
    const eu = genericEntry({ record: base, today: "2026-12-08", regions: ["EU"], ema: ema(false) })[0];
    expect(eu.dataProtection).toEqual({ state: "date", date: "2029-08-26", source: "EMA: Voxzogo 26.08.2021 + 8 years · library: 01.07.2027" });
  });

  it("case 11: orphan market exclusivity is its own value; data protection is not replaced", () => {
    const eu = genericEntry({ record: base, today: "2026-12-08", regions: ["EU"], ema: ema(true) })[0];
    expect(eu.dataProtection).toMatchObject({ date: "2029-08-26" });
    expect(eu.orphan).toMatchObject({ state: "date", date: "2031-08-26" });
    expect(eu.orphan!.source).toContain("orphan indication(s) only");
    expect(eu.marketProtection).toMatchObject({ date: "2031-08-26" });
    expect(eu.best.date).toBe("2031-08-26");
  });
});

describe("case 13: Health Canada copy", () => {
  const canada = { dataProtection: [], csp: [], notListed: ["Dolutegravir"] } as never;
  const fam = [{ ep: "EP2376080B1", us: [], canada: [], latin: [], pct: null, epFiling: null, spc: [], error: null }] as never;
  it("not listed in an earlier copy is unknown, with the copy's date — not 'no data protection'", () => {
    const ca = genericEntry({ record, today: "2026-12-08", regions: ["CA"], family: fam, canada, canadaFreshness: { source: "snapshot", asOf: "2026-06-01" } })[0];
    expect(ca.dataProtection.state).toBe("unknown");
    expect(ca.dataProtection.source).toContain("PIT copy of 01.06.2026 (live source unavailable)");
  });
  it("not listed in the live register is 'none'", () => {
    const ca = genericEntry({ record, today: "2026-12-08", regions: ["CA"], family: fam, canada, canadaFreshness: { source: "live", asOf: "2026-12-01" } })[0];
    expect(ca.dataProtection.state).toBe("none");
  });
});

describe("Türkiye: never 'all ended' while patents of unknown status still run", () => {
  const sema: LibraryRecord = {
    ...record,
    title: "Semaglutide - Injection",
    ingredients: ["Semaglutide"],
    tr: { molecule: none, dataProtection: none },
    patents: [patent("EP1863839B1", "2026", "Molekül"), patent("EP2827885B1", "2033-03-15", "Formülasyon", { tr_validity: "unknown" })],
  };
  const family = [{ ep: "EP1863839", epFiling: "2006-03-20", spc: [], members: [] }] as never;

  it("keeps the worst case open and names the patent", () => {
    const tr = genericEntry({ record: sema, today: "2026-12-15", regions: ["TR"], family }).find((r) => r.key === "TR")!;
    expect(tr.worst.unknown).toBe(true);
    expect(tr.worst.reason).toContain("EP2827885B1");
    expect(tr.worst.reason).toContain("15.03.2033");
  });

  it("shows the molecule patent's end from the EP filing date (no SPC in Türkiye)", () => {
    const tr = genericEntry({ record: sema, today: "2026-12-15", regions: ["TR"], family }).find((r) => r.key === "TR")!;
    expect(tr.molecule).toMatchObject({ state: "date", date: "2026-03-20" });
  });

  it("ends only when nothing of unknown status still runs", () => {
    const done = { ...sema, patents: [sema.patents[0]] };
    const tr = genericEntry({ record: done, today: "2026-12-15", regions: ["TR"], family }).find((r) => r.key === "TR")!;
    expect(tr.worst.unknown).toBeFalsy();
    expect(tr.worst.date).toBeNull();
  });
});

describe("molecule patent per country from the family, also when it ended", () => {
  const member = (country: string, num: string, code: string, label: string, termEnd: string | null, effective?: string) =>
    ({
      country,
      countryName: country === "BR" ? "Brazil" : country,
      applicationNumber: `${country} ${num}`,
      filingDate: "2006-03-20",
      publications: [],
      relation: "direct",
      status: { code, label, tone: "neutral", date: "2020-10-13", basis: "INPADOC event MKLA", verified: true },
      flags: [],
      lastEvent: effective ? { code: "MKLA", country, description: "LAPSED", date: "2020-10-13", influence: "-", text: [`${country} ${num}A 2020-10-13MKLA-LAPSED Effective DATE ${effective}`] } : null,
      events: [],
      termEnd,
      termBasis: null,
      office: null,
      espacenetUrl: "",
    }) as never;
  const sema: LibraryRecord = { ...record, title: "Semaglutide", ingredients: ["Semaglutide"], patents: [patent("EP1863839B1", "2026", "Molekül")] };
  const family = [
    {
      ep: "EP1863839B1",
      us: [],
      canada: [member("CA", "2601784", "lapsed", "Lapsed / expired", null, "20200831")],
      latin: [member("BR", "PI0607762", "granted", "Granted", "2026-03-20")],
      pct: null,
      epFiling: "2006-03-20",
      spc: [],
      error: null,
    },
  ] as never;

  it("Canada: the lapsed counterpart is the molecule patent, with its lapse date (never 'no counterpart')", () => {
    const ca = genericEntry({ record: sema, today: "2026-12-15", regions: ["CA"], family }).find((r) => r.key === "CA")!;
    expect(ca.molecule).toMatchObject({ state: "ended", date: "2020-08-31" });
    expect(ca.molecule.source).toContain("CA 2601784");
  });

  it("Latin America: counterpart term; data protection rule with its legal basis", () => {
    const br = genericEntry({ record: sema, today: "2026-12-15", regions: ["LA"], family }).find((r) => r.key === "LA-BR")!;
    expect(br.molecule).toMatchObject({ state: "date", date: "2026-03-20" });
    expect(br.dataProtection.state).toBe("none");
    expect(br.dataProtection.source).toContain("10.603");
  });
});

describe("PIT worst case: every blocking right assessed", () => {
  it("counts unconfirmed Turkish rights as in force and lists them; a reported lapse clears a patent", () => {
    const r: LibraryRecord = {
      ...record,
      tr: { molecule: none, dataProtection: none },
      patents: [
        patent("EP2376080B1", "2029", "API"),
        patent("EP4106724B1", "2041-02-17", "Formülasyon", { tr_validity: "unknown" }),
        patent("EP3474820B1", "2038-08-24", "Formülasyon", { tr_validity: "unknown" }),
      ],
    };
    const lapsed = { country: "TR", state: "lapsed", date: "2020-01-01", feeYear: null, neverValidated: true, basis: "INPADOC PG25 (TR): lapsed" };
    const family = [{ ep: "EP3474820B1", us: [], canada: [], latin: [], pct: null, epFiling: "2018-08-24", spc: [], error: null, national: { TR: lapsed } }] as never;
    const tr = genericEntry({ record: r, today: "2026-12-15", regions: ["TR"], family }).find((x) => x.key === "TR")!;
    expect(tr.worstCase.date).toBe("2041-02-17");
    expect(tr.blockers).toHaveLength(1);
    expect(tr.blockers[0]).toMatchObject({ id: "EP4106724B1", status: "assumed" });
    expect(tr.cleared[0]).toContain("EP3474820B1");
    expect(tr.cleared[0]).toContain("not validated in Türkiye");
  });
});

describe("EP applications not granted yet", () => {
  it("are pending (counted as if granted) in Europe and Türkiye; a Turkish annual fee confirms a patent", () => {
    const r: LibraryRecord = {
      ...record,
      tr: { molecule: none, dataProtection: none },
      patents: [patent("EP2376080B1", "2029", "API"), patent("EP4106724A1", "2041-02-17", "Formülasyon", { tr_validity: "unknown" }), patent("EP3474820B1", "2038-08-24", "Formülasyon", { tr_validity: "unknown" })],
    };
    const fee = { country: "TR", state: "in-force", date: "2026-07-28", feeYear: 9, neverValidated: false, basis: "INPADOC PGFP (TR): annual fee for year 9 paid on 2026-07-28" };
    const family = [
      { ep: "EP4106724A1", us: [], canada: [], latin: [], pct: null, epFiling: "2021-02-17", epGrant: null, spc: [], error: null, national: {} },
      { ep: "EP3474820B1", us: [], canada: [], latin: [], pct: null, epFiling: "2018-08-24", epGrant: "2024-02-07", spc: [], error: null, national: { TR: fee } },
    ] as never;
    const rows = genericEntry({ record: r, today: "2026-12-15", regions: ["TR", "EU"], family });
    const tr = rows.find((x) => x.key === "TR")!;
    expect(tr.blockers.map((b) => [b.id, b.status])).toEqual([
      ["EP4106724A1", "pending"],
      ["EP3474820B1", "in-force"],
    ]);
    expect(tr.worst.date).toBe("2038-08-24");
    expect(tr.worstCase.date).toBe("2041-02-17");
    expect(rows.find((x) => x.key === "EU")!.blockers[0].status).toBe("pending");
  });
});

describe("Saudi Arabia", () => {
  const m = (country: string, num: string, code: string, termEnd: string | null, relation: "direct" | "related" = "direct") =>
    ({ country, countryName: country, applicationNumber: `${country} ${num}`, filingDate: null, publications: [], relation, status: { code, label: code, tone: "neutral", date: null, basis: "", verified: true }, flags: [], lastEvent: null, events: [], termEnd, termBasis: null, office: null, espacenetUrl: "" }) as never;
  const r: LibraryRecord = { ...record, patents: [patent("EP2376080B1", "2029", "API"), patent("EP3982971B1", "2041", "Formülasyon")] };
  const family = [
    { ep: "EP2376080B1", us: [], canada: [], latin: [], saudi: [m("GC", "2009-14000", "granted", "2029-12-01")], pct: null, epFiling: null, spc: [], error: null },
    { ep: "EP3982971B1", us: [], canada: [], latin: [], saudi: [m("SA", "522431", "granted", "2041-05-01")], pct: null, epFiling: null, spc: [], error: null },
  ] as never;

  it("molecule patent from the GCC member; national SA patent of a restrictive family blocks; data protection rule", () => {
    const sa = genericEntry({ record: r, today: "2026-12-16", regions: ["SA"], family }).find((x) => x.key === "SA")!;
    expect(sa.molecule).toMatchObject({ state: "date", date: "2029-12-01" });
    expect(sa.worstCase.date).toBe("2041-05-01");
    expect(sa.blockers[0]).toMatchObject({ id: "SA 522431", status: "in-force" });
    expect(sa.dataProtection.source).toContain("5 years");
  });
});

describe("Gulf countries when the EPO data has no member there", () => {
  const r: LibraryRecord = { ...record, patents: [patent("EP2376080B1", "2029", "API"), patent("EP3982971B1", "2041", "Formülasyon")] };
  const family = [
    { ep: "EP2376080B1", us: [], canada: [], latin: [], saudi: [], pct: null, epFiling: "2006-03-20", spc: [], error: null },
    { ep: "EP3982971B1", us: [], canada: [], latin: [], saudi: [], pct: null, epFiling: "2021-02-17", spc: [], error: null },
  ] as never;

  it("no record found is not 'no patent' and not a date: family terms are research estimates only", () => {
    for (const key of ["SA", "AE"] as const) {
      const row = genericEntry({ record: r, today: "2026-12-16", regions: [key], family }).find((x) => x.key === key)!;
      expect(row.molecule).toMatchObject({ state: "unknown", date: null });
      expect(verificationOf(row.molecule)).toBe("NO_RECORD");
      expect(row.molecule.estimate?.date).toBe("2026-03-20");
      // The EP family is not a patent here: no blocker, no worst-case date from it.
      expect(row.blockers).toEqual([]);
      expect(row.estimates?.map((e) => [e.what.split(" ")[0], e.date])).toEqual(
        expect.arrayContaining([
          ["Molecule", "2026-03-20"],
          ["EP3982971B1", "2041-02-17"],
        ]),
      );
      expect(row.launch?.status).toBe("open");
      expect(row.launch?.date).toBeNull();
    }
  });
});

describe("SPC on the molecule patent (granted or applied for)", () => {
  it("extends the EU molecule patent to the SPC end; an application alone is counted as granted (estimate)", () => {
    const r: LibraryRecord = {
      ...record,
      eu: { molecule: { kind: "date", date: "2029-07-22", note: null, marked: false, raw: "22.07.2029" }, dataProtection: none },
      patents: [patent("EP2376080B1", "2029-07-22", "API")],
    };
    const spc = [{ country: "FR", state: "pending", grantedOn: null, filedOn: "2024-06-01", endedOn: null, product: null, expires: null }];
    const family = [{ ep: "EP2376080B1", us: [], canada: [], latin: [], pct: null, epFiling: "2009-07-22", spc, error: null }] as never;
    const ema = { reference: { name: "Velsipity", authorised: "2024-02-16", orphan: false }, orphan: [], medicines: [], generics: 0 } as never;
    const eu = genericEntry({ record: r, today: "2026-12-17", regions: ["EU"], family, ema }).find((x) => x.key === "EU")!;
    expect(eu.molecule).toMatchObject({ state: "date", date: "2034-07-22" });
    expect(eu.molecule.source).toMatch(/applied for in FR \(counted as granted\) — assumed granted/);
    expect(verificationOf(eu.molecule)).toBe("ESTIMATED");
    // Without any SPC event the library date stays.
    const plain = genericEntry({ record: r, today: "2026-12-17", regions: ["EU"], family: [{ ep: "EP2376080B1", us: [], canada: [], latin: [], pct: null, epFiling: "2009-07-22", spc: [], error: null }] as never, ema }).find((x) => x.key === "EU")!;
    expect(plain.molecule.date).toBe("2029-07-22");
  });
});

describe("hybrid medicines (EPAR)", () => {
  it("EU data protection has ended: the hybrid relied on a reference whose exclusivity had expired", () => {
    const r: LibraryRecord = { ...record, title: "Leuprolid", ingredients: ["Leuprolid"], eu: { molecule: none, dataProtection: { kind: "date", date: "2030-05-24", note: null, marked: false, raw: "24.05.2030" } } };
    const ema = { reference: null, orphan: [], medicines: [], generics: 1, relying: [{ medicine: { name: "Camcevi", authorised: "2022-05-24" }, kind: "hybrid", reference: "Eligard" }] } as never;
    const eu = genericEntry({ record: r, today: "2026-12-17", regions: ["EU"], ema }).find((x) => x.key === "EU")!;
    expect(eu.dataProtection.state).toBe("ended");
    expect(eu.dataProtection.source).toMatch(/hybrid medicine \(EPAR; reference medicine Eligard\)/);
    expect(verificationOf(eu.dataProtection)).toBe("CALCULATED");
  });
});

describe("molecule patent bounded by the first approval", () => {
  it("is a research estimate only: the library value stays, the launch is not decided by it", () => {
    const r: LibraryRecord = { ...record, title: "Leuprolid", ingredients: ["Leuprolid"], tr: { molecule: none, dataProtection: none }, eu: { molecule: none, dataProtection: none }, patents: [patent("EP2938332B1", "2033", "Formülasyon")] };
    const rows = genericEntry({ record: r, today: "2026-12-17", regions: ["TR", "EU"], firstApproval: { date: "1989-01-26", name: "FDA NDA 019732 LUPRON DEPOT" } });
    for (const row of rows) {
      expect(row.molecule.source).toMatch(/^Library/);
      expect(verificationOf(row.molecule)).toBe("LIBRARY_ONLY");
      expect(row.molecule.estimate).toMatchObject({ date: "2014-07-26" });
      expect(row.estimates?.[0]).toMatchObject({ date: "2014-07-26" });
    }
    const recent = genericEntry({ record: r, today: "2026-12-17", regions: ["EU"], firstApproval: { date: "2015-01-01", name: "EMA X" } })[0];
    expect(recent.molecule.estimate).toBeUndefined();
  });
});

describe("Gulf rows without EPO family data", () => {
  it("the UAE row is still built, with its data-protection basis", () => {
    const rows = genericEntry({ record, today: "2026-12-17", regions: ["AE", "SA"], family: [] as never });
    const ae = rows.find((x) => x.key === "AE")!;
    expect(ae).toBeTruthy();
    expect(ae.dataProtection.source).toMatch(/Requires manual review.*Decree 321\/2020.*Federal Law 11\/2021 art\. 62\(2\).*No official dataset imported/);
    expect(verificationOf(ae.dataProtection)).toBe("REVIEW");
    // With EDE products, the earliest registration found is only a research estimate.
    const withEde = genericEntry({ record, today: "2026-12-17", regions: ["AE"], family: [] as never, aeProducts: { count: 2, earliest: { name: "OZEMPIC", date: "2019-05-01" }, datasetDate: "2026-12-20" } })[0];
    expect(withEde.dataProtection.state).toBe("unknown");
    expect(withEde.dataProtection.source).toMatch(/not assumed to be the originator's first UAE authorisation/);
    // Registered before Decree 321/2020 (about October 2020): outside its 8 years (art. 6).
    expect(withEde.estimates?.find((e) => e.what === "Data protection")).toBeUndefined();
    const later = genericEntry({ record, today: "2026-12-17", regions: ["AE"], family: [] as never, aeProducts: { count: 1, earliest: { name: "NEW", date: "2023-05-01" }, datasetDate: "2026-12-20" } })[0];
    expect(later.estimates?.find((e) => e.what === "Data protection")).toMatchObject({ date: "2031-05-01" });
    expect(withEde.launch?.status).toBe("open");
    expect(rows.find((x) => x.key === "SA")).toBeTruthy();
  });
});

describe("Central America and Eastern Europe", () => {
  const a = (country: string, termEnd: string) =>
    ({
      country,
      countryName: country,
      applicationNumber: `${country} 1`,
      filingDate: null,
      publications: [],
      relation: "direct",
      status: { code: "granted", label: "granted", tone: "positive", date: null, basis: "", verified: true },
      flags: [],
      lastEvent: null,
      events: [],
      termEnd,
      office: null,
      espacenetUrl: "",
    }) as never;
  const r: LibraryRecord = { ...record, patents: [patent("EP2376080B1", "2029", "API")] };
  const fam = (epFiling: string, extra: Record<string, unknown> = {}) =>
    [{ ep: "EP2376080B1", us: [], canada: [], latin: [], saudi: [], east: [], pct: null, epFiling, spc: [], error: null, national: {}, ...extra }] as never;
  const today = "2026-12-22";

  it("Central America: all seven countries, family member or no record found", () => {
    const rows = genericEntry({ record: r, today, regions: ["CAM"], family: fam("2009-07-22", { latin: [a("GT", "2029-07-22")] }) });
    expect(rows.map((x) => x.key)).toEqual(["CAM-GT", "CAM-BZ", "CAM-HN", "CAM-SV", "CAM-NI", "CAM-CR", "CAM-PA"]);
    expect(rows[0].molecule).toMatchObject({ state: "date", date: "2029-07-22" });
    expect(verificationOf(rows[1].molecule)).toBe("NO_RECORD");
    expect(rows[1].dataProtection.source).toMatch(/No verified data-protection rule for Belize/);
    expect(rows[0].dataProtection.source).toMatch(/CAFTA/);
  });

  it("EU member: EP filed after accession — term, SPC in that country, validation not reported → estimated", () => {
    const ema = { reference: { name: "Brand", authorised: "2024-02-16", orphan: false }, orphan: [], medicines: [], generics: 0 } as never;
    const pending = [{ country: "PL", state: "pending", grantedOn: null, filedOn: "2024-06-01", endedOn: null, product: null, expires: null }];
    const rows = genericEntry({ record: r, today, regions: ["EEU"], family: fam("2009-07-22", { spc: pending }), ema });
    const pl = rows.find((x) => x.key === "EEU-PL")!;
    expect(pl.molecule).toMatchObject({ state: "date", date: "2034-07-22" });
    expect(pl.molecule.source).toMatch(/applied for in PL.*counted as in force/);
    expect(verificationOf(pl.molecule)).toBe("ESTIMATED");
    // EU data protection is shared with the Europe row.
    expect(pl.dataProtection.date).toBe("2032-02-16");
    // No SPC event for Czechia: the term only.
    expect(rows.find((x) => x.key === "EEU-CZ")!.molecule.date).toBe("2029-07-22");
  });

  it("EP filed before accession does not cover the country; a lapse reported to the EPO ends it", () => {
    const rows = genericEntry({
      record: r,
      today,
      regions: ["EEU"],
      family: fam("2003-06-01", { national: { CZ: { country: "CZ", state: "lapsed", date: "2015-03-01", feeYear: null, neverValidated: false, basis: "INPADOC PG25 (CZ)" } } }),
    });
    expect(rows.find((x) => x.key === "EEU-PL")!.molecule.source).toMatch(/before Poland joined the EPC \(01\.03\.2004\)/);
    expect(verificationOf(rows.find((x) => x.key === "EEU-PL")!.molecule)).toBe("NO_RECORD");
    expect(rows.find((x) => x.key === "EEU-CZ")!.molecule).toMatchObject({ state: "ended", date: "2015-03-01" });
  });

  it("Russia: Eurasian patent counts; Ukraine without a member: no record found; rules not verified", () => {
    const rows = genericEntry({ record: r, today, regions: ["EEU"], family: fam("2009-07-22", { east: [a("EA", "2029-07-20")] }) });
    const ru = rows.find((x) => x.key === "EEU-RU")!;
    expect(ru.molecule).toMatchObject({ state: "date", date: "2029-07-20" });
    expect(ru.molecule.source).toMatch(/Eurasian patent, in effect in Russia/);
    expect(ru.dataProtection.source).toMatch(/6 years.*official text not read/);
    const ua = rows.find((x) => x.key === "EEU-UA")!;
    expect(verificationOf(ua.molecule)).toBe("NO_RECORD");
    expect(ua.launch?.status).toBe("open");
  });
});
