import { describe, expect, it } from "vitest";
import type { FamilyMember, PatentFamily } from "../../epo/familyParser";
import { buildLatinResult } from "../../latin/buildLatin";
import { buildPatentReport, overview } from "../../report/counterparts";
import { brazilTerm, brKey, inpiEvents, inpiWanted, isUtilityModel, readDispatches, withInpiRecords, woKey, type InpiData, type InpiMeta, type InpiRecord } from "../inpi";

/** Dates of the issues used below: INPI publishes every Tuesday (2920 = 22.12.2026). */
const issues = Object.fromEntries(Array.from({ length: 640 }, (_, i) => [String(2920 - i), new Date(Date.UTC(2026, 11, 22) - i * 7 * 86400_000).toISOString().slice(0, 10)]));
const meta: InpiMeta = { last: 2920, lastDate: "2026-12-22", first: 1878, applications: 8, issues };
const read = (e: InpiRecord["e"]) => readDispatches(inpiEvents({ e }, issues));

// Records as INPI's gazette has them (shortened; the private nullity requester is left out).
const ANNULLED: InpiRecord = {
  f: "2014-09-04", w: "2015036902", h: "GLENMARK SPECIALTY S.A. (CH)", x: ["A61K 9/00"],
  e: [
    [2328, "1.1"], [2428, "1.3"], [2709, "9.1"],
    [2714, "16.1", "Prazo de Validade: 20 (vinte) anos contados a partir de 04/09/2014, observadas as condições legais"],
    [2741, "17.1", "Requerente da nulidade: X - 870230058605 - 5/7/2023"],
    [2793, "200", "Requerente da Nulidade: X Decisão: Nulidade conhecida e provida. Anulado o privilégio. [200]"],
    [2798, "22.15", "Processo Nº: 1006412-07.2024.4.01.3400@ SUBJUDICE @ Autor: GLENMARK SPECIALTY S.A. @ Réu(s): INSTITUTO NACIONAL DA PROPRIEDADE INDUSTRIAL ? INPI"],
    [2806, "22.15", "Processo Nº: 1029243-64.2024.4.01.0000@ sub judice @ Autor: GLENMARK SPECIALTY S.A. @ Réu(s): INSTITUTO NACIONAL DA PROPRIEDADE INDUSTRIAL ? INPI"],
  ],
};
const REGRANTED: InpiRecord["e"] = [
  [2512, "1.1"], [2517, "1.3"], [2678, "6.23"], [2835, "9.1"],
  [2845, "16.1", "Prazo de Validade: 20 (vinte) anos contados a partir de 28/06/2018, observadas as condições legais"],
  [2879, "16.4", "Anulada a publicação código 16.1 na RPI nº 2845 de 15/07/2025 por ter sido indevida."],
];
const APPEALED: InpiRecord = { f: "2019-02-22", w: "2019162902", d: ["BR122026006638"], x: ["A61K 47/36"], e: [[2598, "1.1"], [2606, "1.3"], [2868, "7.1"], [2885, "15.50", "O pedido foi dividido no BR122026006638-1"], [2887, "9.2"], [2896, "12.2"]] };
const DIVISIONAL: InpiRecord = { f: "2019-02-22", p: "BR112020016817", x: ["A61K 47/36"], e: [[2882, "2.10"], [2885, "2.4"], [2887, "3.1"]] };

describe("INPI gazette: numbers", () => {
  it("reads both numbering systems", () => {
    expect(brKey("BR 11 2015 018251-8 A2")).toBe("BR112015018251");
    expect(brKey("112015018251")).toBe("BR112015018251");
    expect(brKey("PI0014722-0")).toBe("BRPI0014722");
    expect(brKey("0014722")).toBe("BRPI0014722");
    expect(woKey("2015049665")).toBe("2015049665");
    expect(woKey("0142246")).toBe("2001042246");
    expect(isUtilityModel("BRMU8000001")).toBe(true);
    expect(isUtilityModel("BR112015018251")).toBe(false);
  });
});

describe("INPI gazette: status", () => {
  it("nullity granted: annulled, and the owner's court action stays recorded", () => {
    const r = read(ANNULLED.e);
    expect(r.status).toMatchObject({ code: "grant-cancelled", date: "2024-07-16" });
    expect(r.status!.basis).toContain("RPI) 2793");
    expect(r.flags.filter((f) => f.kind === "nullity")).toHaveLength(0);
    expect(r.flags).toMatchObject([{ kind: "litigation", date: "2024-10-15", label: "Court action recorded (2 notices)" }]);
    expect(r.flags[0].detail).toMatch(/^Claimant: GLENMARK SPECIALTY S\.A\./);
  });

  it("a grant published by mistake does not count; the later one does", () => {
    expect(read(REGRANTED).status).toMatchObject({ code: "grant-intended" });
    expect(read([...REGRANTED, [2887, "9.1.3"], [2890, "16.1"]]).status).toMatchObject({ code: "granted", date: "2026-05-26" });
  });

  it("refused, appealed, appeal dismissed", () => {
    expect(read(APPEALED.e).status).toMatchObject({ code: "refusal-appealed", date: "2026-07-07" });
    expect(read([...APPEALED.e, [2915, "111", "Recurso conhecido e negado provimento. Mantido o indeferimento do pedido. [111]"]]).status).toMatchObject({ code: "refused", label: "Refused (appeal dismissed)", date: "2026-11-17" });
    expect(read([...APPEALED.e, [2915, "100.2"]]).status).toMatchObject({ code: "examination" });
  });

  it("divisional archived, appeal dismissed", () => {
    expect(read([[2767, "2.10"], [2775, "11.12", "Dividido do PCT 11 2015 018251-8"], [2785, "12.3"], [2795, "115", "Recurso conhecido e negado o provimento. Mantida a decisão recorrida. [115]"]]).status).toMatchObject({ code: "withdrawn", label: "Archived (appeal dismissed)", date: "2024-07-30" });
  });

  it("an unpaid fee ends the application only until it is restored", () => {
    const e: InpiRecord["e"] = [[2600, "1.3"], [2700, "8.6"]];
    expect(read(e).status).toMatchObject({ code: "withdrawn" });
    expect(read([...e, [2710, "8.7"]]).status).toMatchObject({ code: "examination" });
  });

  it("term: 20 years from filing, also when the grant said 10 years from grant", () => {
    const ev = (text: string) => inpiEvents({ e: [[2400, "16.1", text]] }, issues);
    expect(brazilTerm("BR112015018252", "2014-09-04", ev("20 (vinte) anos contados a partir de 04/09/2014"))).toMatchObject({ end: "2034-09-04" });
    const old = brazilTerm("BRPI0014722", "2000-10-13", ev("10 (dez) anos contados a partir de 03/01/2017"));
    expect(old.end).toBe("2020-10-13");
    expect(old.basis).toContain("ADI 5529");
    expect(brazilTerm("BRMU8000001", "2015-01-10", []).end).toBe("2030-01-10");
  });
});

describe("INPI gazette joined with the INPADOC family", () => {
  const WO = { country: "WO", docNumber: "2019IB051478", kind: "W", date: "2019-02-22" };
  const IN = { country: "IN", docNumber: "201821006846", kind: "A", date: "2018-02-23" };
  const m = (country: string, docNumber: string, kind: string, date: string, priorities = [IN, WO]): FamilyMember => ({
    familyId: "1", publication: { country, docNumber, kind, date }, application: { country, docNumber: `${country}${docNumber}`, kind: "A", date: "2019-02-22" }, priorities, legal: [],
  });
  const wo: FamilyMember = { ...m("WO", "2019162902", "A1", "2019-08-29", [IN]), application: { country: "IB", docNumber: "2019051478", kind: "W", date: "2019-02-22" } };
  const family: PatentFamily = { totalResultCount: 2, legalRequested: true, members: [wo, m("EP", "3755375", "B1", "2024-12-25")] };
  const data: InpiData = { meta, records: new Map([["BR112020016817", APPEALED], ["BR122026006638", DIVISIONAL]]), byWo: new Map([["2019162902", ["BR112020016817"]]]) };

  it("adds the national phase and its divisional the EPO does not have", () => {
    expect(inpiWanted(family)).toEqual({ wo: ["2019162902"], br: [] });
    const r = buildLatinResult(withInpiRecords(family, data), "EP3755375", "3755375", new Date("2026-12-25T00:00:00Z"));
    expect(r.direct.map((a) => [a.publications[0].number, a.status.code, a.termEnd])).toEqual([
      ["BR112020016817A2", "refusal-appealed", "2039-02-22"],
      ["BR122026006638A2", "examination", "2039-02-22"],
    ]);
    expect(r.direct[1].national?.divisionalOf).toBe("BR112020016817");
  });

  it("a patent INPI granted gets its patent number although the EPO has only the application", () => {
    const granted: InpiData = { meta, records: new Map([["BR112020016817", { f: "2019-02-22", e: [[2606, "1.3"], [2887, "9.1"], [2890, "16.1"]] }]]), byWo: new Map() };
    const out = withInpiRecords({ ...family, members: [...family.members, m("BR", "112020016817", "A2", "2020-12-15")] }, granted);
    const r = buildLatinResult(out, "EP3755375", "3755375", new Date("2026-12-25T00:00:00Z"));
    expect(r.direct).toHaveLength(1);
    expect(r.direct[0].publications.map((p) => p.number)).toEqual(["BR112020016817A2", "BR112020016817B1"]);
    expect(r.direct[0].status).toMatchObject({ code: "granted", date: "2026-05-26" });
  });

  it("counterparts report: Brazil with INPI's status and a short remark", () => {
    const report = (records: InpiData["records"]) =>
      buildPatentReport({
        input: "EP3755375", note: null, givenYear: null, anchor: { country: "EP", docNumber: "3755375" }, family: withInpiRecords(family, { ...data, records }),
        register: { code: "NO_OPPOSITION_FILED", epoText: null, title: "T", applicant: "A" }, biblio: null, today: "2026-12-25", inpi: { issue: 2920, asOf: "2026-12-22" },
      });
    const a = report(data.records);
    expect(a.countries.find((c) => c.code === "BR")!.lines.map((l) => [l.label, l.expires])).toEqual([["Başvuru - ret itirazı", "2039-02-22"], ["Başvuru - incelemede", "2039-02-22"]]);
    expect(a.remarks).toEqual(["Brezilya BR112020016817: 05.05.2026 tarihinde reddedildi; 07.07.2026 tarihli itiraz sonuçlanmadı."]);
    const b = report(new Map([["BR112020016817", ANNULLED]]));
    expect(b.countries.find((c) => c.code === "BR")!.lines[0]).toMatchObject({ label: "İptal edildi", state: "ended", endedOn: "2024-07-16" });
    expect(b.remarks[0]).toBe("Brezilya BR112020016817: patent 16.07.2024 tarihinde INPI tarafından iptal edildi; patent sahibinin açtığı dava kaydı var (15.10.2024), sonucu gazetede yok.");
    expect(b.remarks.join(" ")).not.toContain("Requerente");
  });

  it("country table: an annulled patent is not hidden behind a granted family member", () => {
    const other: InpiRecord = { f: "2018-06-28", x: ["A61K 9/00"], e: [...REGRANTED, [2890, "16.1"]] };
    const rel = m("BR", "112018076537", "A2", "2019-04-02", [{ country: "US", docNumber: "201762526821", kind: "P", date: "2017-06-29" }]);
    const fam = withInpiRecords({ ...family, members: [...family.members, rel] }, { ...data, records: new Map([["BR112020016817", ANNULLED], ["BR112018076537", other]]) });
    const r = buildPatentReport({
      input: "EP3755375", note: null, givenYear: null, anchor: { country: "EP", docNumber: "3755375" }, family: fam,
      register: { code: "NO_OPPOSITION_FILED", epoText: null, title: "T", applicant: "A" }, biblio: null, today: "2026-12-25",
    });
    expect(overview([r]).find((c) => c.country === "Brezilya")!.cells[0]).toMatchObject({ family: true, status: "Tescilli", ended: { status: "İptal edildi", date: "16.07.2024" } });
  });
});
