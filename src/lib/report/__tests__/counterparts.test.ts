import { describe, expect, it } from "vitest";
import type { FamilyMember, LegalEvent, PatentFamily } from "../../epo/familyParser";
import { buildPatentReport, describeTitle, overview, reportRows, type ReportInput } from "../counterparts";

const ev = (code: string, description: string, date: string, ...text: string[]): LegalEvent => ({
  code, country: "EP", description, date, influence: null, text: text.map((t) => `XX    1A  ${date}${code} ${description} ${t}`),
});
const PG25 = (cc: string, eff: string, why = "LAPSE BECAUSE OF FAILURE TO SUBMIT A TRANSLATION OF THE DESCRIPTION OR TO PAY THE FEE WITHIN THE PRESCRIBED TIME-LIMIT") =>
  ev("PG25", "LAPSED IN A CONTRACTING STATE [ANNOUNCED VIA POSTGRANT INFORMATION FROM NATIONAL OFFICE TO EPO]", "2022-06-01", `Ref Country Code ${cc}`, `Free Format Text ${why}`, `Effective DATE ${eff}`);
const PGFP = (cc: string, paid: string, year: number) =>
  ev("PGFP", "ANNUAL FEE PAID TO NATIONAL OFFICE  [ANNOUNCED VIA POSTGRANT INFORMATION FROM NATIONAL OFFICE TO EPO]", "2026-10-01", `Ref Country Code ${cc}`, `Payment DATE ${paid}`, `Year of Fee Payment ${year}`);
const WO = { country: "WO", docNumber: "2014IB64233", kind: "W", date: "2014-09-04" };
const IN = { country: "IN", docNumber: "MU2013", kind: "A", date: "2013-09-13" };
const m = (country: string, docNumber: string, kind: string, date: string, legal: LegalEvent[] = [], filed = "2014-09-04", priorities = [IN, WO]): FamilyMember => ({
  familyId: "1", publication: { country, docNumber, kind, date }, application: { country, docNumber: `${country}${docNumber}`, kind: "A", date: filed }, priorities, legal,
});
const fam = (...members: FamilyMember[]): PatentFamily => ({ totalResultCount: members.length, legalRequested: true, members });
const run = (family: PatentFamily, extra: Partial<ReportInput> = {}) =>
  buildPatentReport({
    input: "EP3043773B1", note: "Formulation", givenYear: "2034", anchor: { country: "EP", docNumber: "3043773" }, family,
    register: { code: "NO_OPPOSITION_FILED", epoText: null, title: "T", applicant: "A" }, biblio: null, today: "2026-12-22", ...extra,
  });
const line = (r: ReturnType<typeof run>, cc: string) => r.countries.find((c) => c.code === cc)!.lines[0];
const EA_LAPSE = "LAPSE OF A EURASIAN PATENT DUE TO NON-PAYMENT OF RENEWAL FEES WITHIN THE TIME LIMIT IN THE FOLLOWING DESIGNATED STATE(S)";

describe("counterparts report", () => {
  const wo: FamilyMember = { ...m("WO", "2015036902", "A1", "2015-03-19", [], "2014-09-04", [IN]), application: { country: "IB", docNumber: "2014064233", kind: "W", date: "2014-09-04" } };
  const ep = (legal: LegalEvent[]) => [m("EP", "3043773", "A1", "2016-07-20", legal), m("EP", "3043773", "B1", "2021-06-30", legal)];

  it("covers the 24 countries in the order asked", () => {
    const r = run(fam(wo, ...ep([])));
    expect(r.countries.map((c) => c.code).join(" ")).toBe("CA BR GT BZ HN SV NI CR PA PL CZ SK HU RO BG HR SI EE LV LT UA MD BY RU");
    expect(r.expires).toBe("2034-09-04");
  });

  it("EP states: fee paid, never validated, lapsed after validation, translation only, no report", () => {
    const r = run(
      fam(
        wo,
        ...ep([PGFP("PL", "20260820", 13), PG25("BG", "20210930"), PGFP("CZ", "20230820", 10), PG25("CZ", "20240904", "LAPSE BECAUSE OF NON-PAYMENT OF DUE FEES")]),
        m("LT", "3043773", "T", "2021-09-27"),
      ),
    );
    expect(line(r, "PL")).toMatchObject({ state: "in-force", expires: "2034-09-04", fee: { date: "2026-08-20", year: 13 } });
    expect(line(r, "BG")).toMatchObject({ state: "ended", label: "Valide edilmedi", expires: null });
    expect(line(r, "CZ")).toMatchObject({ state: "ended", label: "Düştü", endedOn: "2024-09-04" });
    expect(line(r, "LT")).toMatchObject({ state: "granted", label: "Tescilli" });
    expect(line(r, "HU")).toMatchObject({ state: "unconfirmed" });
    // Filed in 2014: before the Moldovan validation agreement and the EPC accession.
    expect(line(r, "MD").state).toBe("none");
  });

  it("unitary effect covers its states only", () => {
    const u = ev("U07", "UNITARY EFFECT REGISTERED", "2025-04-01", "Designated State(s) AT BE BG DE DK EE FI FR IT LT LU LV MT NL PT RO SE SI");
    const r = run(fam(wo, ...ep([u])));
    for (const cc of ["BG", "EE", "LV", "LT", "RO", "SI"]) expect(line(r, cc)).toMatchObject({ state: "in-force", route: "Üniter patent (UP)" });
    for (const cc of ["PL", "CZ", "SK", "HU", "HR"]) expect(line(r, cc).state).toBe("unconfirmed");
  });

  it("Eurasian patent: a lapse in other states does not end it in Russia", () => {
    const ea = m("EA", "201690001", "B1", "2019-01-31", [ev("MM4A", EA_LAPSE, "2020-08-31", "Designated state(s): AM AZ BY KZ KG TJ TM")]);
    const r = run(fam(wo, ...ep([]), ea));
    expect(line(r, "RU")).toMatchObject({ state: "granted", expires: "2034-09-04" });
    expect(line(r, "BY")).toMatchObject({ state: "ended", endedOn: "2020-08-31" });
  });

  it("national members: granted UA (C2), refused, published only; related filings kept apart", () => {
    const other = { country: "WO", docNumber: "2017IB00001", kind: "W", date: "2017-06-01" };
    const r = run(
      fam(wo, ...ep([]), m("UA", "116793", "C2", "2018-05-10"), m("GT", "201600050", "A", "2018-01-01"), m("CA", "3000000", "A1", "2018-01-01", [], "2017-06-01", [other])),
    );
    expect(line(r, "UA")).toMatchObject({ state: "granted", expires: "2034-09-04" });
    expect(line(r, "GT")).toMatchObject({ state: "pending", label: "Başvuru - incelemede" });
    const ca = r.countries.find((c) => c.code === "CA")!;
    expect(ca.lines[0].state).toBe("none");
    expect(ca.lines[0].notes[0]).toMatch(/13\.03\.2016/); // priority + 30 months
    expect(ca.related).toHaveLength(1);
  });

  it("revoked EP ends every EP-based right; pending EP is pending", () => {
    const reg = (code: "FINALLY_REVOKED" | "UNDER_EXAMINATION" | "APPEAL_PENDING" | "OPPOSITION_PERIOD_OPEN") => ({ register: { code, epoText: null, title: null, applicant: null } });
    expect(line(run(fam(wo, ...ep([PGFP("PL", "20260820", 13)])), reg("FINALLY_REVOKED")), "PL")).toMatchObject({ state: "ended", label: "İptal edildi" });
    expect(line(run(fam(wo, ep([])[0]), reg("UNDER_EXAMINATION")), "PL")).toMatchObject({ state: "pending", label: "EP İncelemede" });
    // Refused and under appeal: the EP procedure still runs. After the grant an appeal is one in opposition.
    expect(line(run(fam(wo, ep([])[0]), reg("APPEAL_PENDING")), "PL")).toMatchObject({ state: "pending", label: "EP İncelemede" });
    expect(run(fam(wo, ...ep([])), reg("APPEAL_PENDING")).epStatus).toMatchObject({ tone: "live", label: "Tescilli (temyiz sürüyor)" });
    // Just granted: the B publication is not in the family data yet.
    expect(line(run(fam(wo, ep([])[0]), reg("OPPOSITION_PERIOD_OPEN")), "PL")).toMatchObject({ state: "unconfirmed", label: "Teyit edilmedi" });
  });

  it("WO without a regional phase: national-phase deadlines from the registry", () => {
    const pr = { country: "IN", docNumber: "2023", kind: "A", date: "2023-11-24" };
    const r = run(fam(m("WO", "2025109499", "A1", "2025-05-30", [], "2024-11-22", [pr])), { anchor: { country: "WO", docNumber: "2025109499" }, register: null });
    expect(r.expires).toBe("2044-11-22");
    expect(line(r, "CA")).toMatchObject({ state: "none" });
    expect(line(r, "CA").notes.join(" ")).toMatch(/24\.05\.2026.*henüz yayımlanmamış/);
    expect(line(r, "PL").notes[0]).toMatch(/EP bölgesel aşama süresi 24\.06\.2026/);
  });

  it("WO number: its national phases are direct counterparts", () => {
    const r = run(fam(wo, m("CA", "2923893", "A1", "2015-03-19"), ...ep([PGFP("PL", "20260820", 13)])), { anchor: { country: "WO", docNumber: "2015036902" } });
    expect(r.ep).toBe("EP3043773B1");
    expect(line(r, "CA").application).toMatch(/CA/);
    expect(r.countries[0].related).toHaveLength(0);
    expect(line(r, "PL").state).toBe("in-force");
  });

  it("rows: no empty or never-validated countries; INPADOC family members counted with the rest", () => {
    const other = { country: "WO", docNumber: "2017IB00001", kind: "W", date: "2017-06-01" };
    const f = fam(
      wo, ...ep([PGFP("PL", "20260820", 13), PG25("BG", "20210930")]), m("UA", "116793", "A", "2017-01-01"), m("UA", "116793", "C2", "2018-05-10"),
      m("CA", "3000000", "A1", "2018-01-01", [], "2017-06-01", [other]), m("EP", "3999999", "A1", "2018-01-01", [], "2017-06-01", [other]),
    );
    const r = run(f);
    const rows = reportRows(r);
    const has = (list: typeof rows, name: string) => list.filter((q) => q.countries.includes(name));
    for (const gone of ["Guatemala", "Belize", "Panama", "Bulgaristan", "Belarus"]) expect(has(rows, gone)).toHaveLength(0);
    expect(has(rows, "Kanada")).toMatchObject([{ number: "CA3000000A1", family: true, status: "Başvuru - incelemede" }]);
    expect(has(rows, "Ukrayna")).toMatchObject([{ number: "UA116793C2", family: false, status: "Tescilli", date: "04.09.2034" }]);
    // Countries with the same right, status and date share a row.
    expect(has(rows, "Çekya")[0].countries).toEqual(["Çekya", "Slovakya", "Macaristan", "Romanya", "Hırvatistan", "Slovenya", "Estonya", "Letonya", "Litvanya"]);

    // The last table has every country; "—" (null) where nothing was found.
    const table = overview([r, { ...r, error: "x", countries: [] }]);
    expect(table).toHaveLength(24);
    const cell = (name: string) => table.find((q) => q.country === name)!.cells;
    expect(cell("Guatemala")).toEqual([null, null]);
    expect(cell("Bulgaristan")[0]).toBeNull();
    expect(cell("Kanada")[0]).toMatchObject({ family: true, alsoFamily: false, date: "01.06.2037" });
    expect(cell("Polonya")[0]).toMatchObject({ status: "Yürürlükte", family: false });

    // A granted EP of the family gets rows from its own Register status; ended ones get none.
    const granted = fam(...f.members, m("EP", "3999999", "B1", "2020-01-01", [], "2017-06-01", [other]));
    const live = reportRows(run(granted, { familyEps: [{ doc: "3999999", register: { code: "NO_OPPOSITION_FILED" } }] }));
    expect(has(live, "Polonya")).toMatchObject([{ family: false, status: "Yürürlükte" }, { family: true, number: "EP3999999B1", status: "Teyit edilmedi", date: "01.06.2037" }]);
    const both = overview([run(granted, { familyEps: [{ doc: "3999999", register: { code: "NO_OPPOSITION_FILED" } }] })]);
    expect(both.find((q) => q.country === "Polonya")!.cells[0]).toMatchObject({ family: false, alsoFamily: true, status: "Yürürlükte" });
    const pending = run(f, { familyEps: [{ doc: "3999999", register: { code: "UNDER_EXAMINATION" } }] });
    // A pending one: one row for all EPC states, and the state of countries where the patent itself was never validated.
    const added = reportRows(pending).filter((q) => q.number === "EP3999999A1");
    expect(added).toMatchObject([{ family: true, status: "EP İncelemede", state: "pending", date: "01.06.2037" }]);
    expect(added[0].countries).toContain("Bulgaristan");
    expect(added[0].countries).not.toContain("Ukrayna");
    expect(reportRows(pending)).toHaveLength(rows.length + 1);
    const at = (name: string) => overview([pending]).find((q) => q.country === name)!.cells[0];
    expect(at("Bulgaristan")).toMatchObject({ status: "EP İncelemede", family: true });
    expect(at("Polonya")).toMatchObject({ status: "Yürürlükte", family: false, alsoFamily: true });
    expect(reportRows(run(f, { familyEps: [{ doc: "3999999", register: { code: "APPLICATION_WITHDRAWN" } }] }))).toEqual(rows);
  });

  it("an SPC publication of an EPC state is a note on the EP's line, not an application", () => {
    const pl = PGFP("LT", "20260820", 13);
    const spcf: LegalEvent = {
      ...ev("REG", "REFERENCE TO A NATIONAL CODE", "2026-11-10", "Free Format Text PRODUCT NAME: X; FIRST REGISTRATION: AT 140638 20210426"),
      ref: { country: "LT", code: "SPCF", description: "FILING AN SPC" },
    };
    const lt = { ...m("LT", "PA2026539", "I1", "2026-11-10", [], "2026-10-28"), priorities: [{ country: "EP", docNumber: "14781946", kind: "A", date: "2014-09-04" }] };
    const r = run(fam(wo, ...ep([pl, spcf]), lt));
    const c = r.countries.find((q) => q.code === "LT")!;
    expect(c.lines).toHaveLength(1);
    expect(c.related).toHaveLength(0);
    // First authorisation 26.04.2021 + 15 years, below the patent's term + 5 years.
    expect(c.lines[0]).toMatchObject({ label: "Yürürlükte", spc: "SPC: 04.2036" });
    expect(reportRows(r).find((q) => q.countries.includes("Litvanya"))!.date).toBe("04.09.2034\nSPC: 04.2036");
    expect(overview([r]).find((q) => q.country === "Litvanya")!.cells[0]).toMatchObject({ spc: "SPC: 04.2036" });
  });

  it("Moldova before its EPC accession: covered when the validation fee was paid", () => {
    const pending = (validation?: string[]) => run(fam(m("EP", "3043773", "A1", "2026-07-08", [], "2024-11-21", [{ country: "IN", docNumber: "2023", kind: "A", date: "2023-11-21" }])), { register: { code: "UNDER_EXAMINATION", epoText: null, title: null, applicant: null, validation } });
    expect(line(pending(["MA", "MD"]), "MD")).toMatchObject({ state: "pending", label: "EP İncelemede" });
    expect(line(pending(["MA"]), "MD")).toMatchObject({ state: "none" });
  });

  it("family members name the EP they go with; the last table gives all their dates", () => {
    const p = (docNumber: string, date: string) => ({ country: "IB", docNumber, kind: "W", date });
    const A = p("2017000001", "2017-06-01");
    const B = p("2018000001", "2018-06-01");
    const div: FamilyMember = { ...m("EP", "3888888", "A1", "2020-01-01", [], "2014-09-04"), priorities: [...ep([])[0].priorities, { country: "EP", docNumber: "14781946", kind: "A", date: "2014-09-04" }] };
    const epA = ep([]).map((e) => ({ ...e, application: { country: "EP", docNumber: "14781946", kind: "A", date: "2014-09-04" } }));
    const f = fam(
      wo, ...epA, div,
      m("EP", "3999999", "B1", "2020-01-01", [], "2017-06-01", [A]), m("EP", "3777777", "B1", "2021-01-01", [], "2018-06-01", [B]),
      m("EA", "201892321", "A1", "2020-04-09", [], "2017-06-01", [A]), m("EA", "202091744", "A1", "2021-01-15", [], "2018-06-01", [B]),
    );
    const r = run(f, { familyEps: [{ doc: "3888888", register: { code: "UNDER_EXAMINATION" } }] });
    const by = Object.fromEntries(reportRows(r).map((q) => [q.number, q.origin]));
    expect(by).toMatchObject({ EA201892321A1: "EP3999999 karşılığı", EA202091744A1: "EP3777777 karşılığı", EP3888888A1: "EP3043773 bölünmüş başvurusu" });
    expect(reportRows(r).filter((q) => !q.family).every((q) => q.origin === null)).toBe(true);
    expect(overview([r]).find((q) => q.country === "Belarus")!.cells[0]).toMatchObject({ family: true, status: "Başvuru - incelemede", date: "01.06.2037 · 01.06.2038" });
  });

  it("describes a patent from its official title when no text was given", () => {
    expect(describeTitle("TREATMENT OF ALLERGIC RHINITIS IN PEDIATRIC SUBJECTS USING A COMBINATION OF MOMETASONE AND OLOPATADINE")).toBe("Combination for use in treating allergic rhinitis in pediatric subjects");
    expect(describeTitle("Dispensing device and pharmaceutical composition for the treatment of rhinitis")).toBe("Device and formulation for use in treating rhinitis");
    expect(describeTitle("STABLE FIXED DOSE PHARMACEUTICAL COMPOSITION COMPRISING MOMETASONE AND OLOPATADINE")).toBe("Formulation");
    expect(describeTitle("SOMETHING ELSE ENTIRELY")).toBe("Something else entirely");
    expect(describeTitle(null)).toBeNull();
    expect(run(fam(wo, ...ep([])), { note: null, register: { code: "NO_OPPOSITION_FILED", epoText: null, title: "Nasal spray", applicant: null } }).note).toBe("Formulation");
  });
});
