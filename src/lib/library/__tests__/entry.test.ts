import { describe, expect, it } from "vitest";
import { genericEntry, moleculePatent } from "../entry";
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
  title: "Dolutegravir + Lamivudine",
  ingredients: ["Dolutegravir", "Lamivudine"],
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

  it("best case = molecule patent / regulatory; worst case = latest other blocking patent", () => {
    const rows = genericEntry({ record, today: "2026-12-08" });
    const tr = rows.find((r) => r.key === "TR")!;
    expect(tr.best).toEqual({ date: "2031-01-24", reason: "Molecule patent EP2376080B1" });
    // EP3694522 is not valid in TR; EP3494972 (revoked, under appeal) is still counted as restrictive.
    expect(tr.worst.date).toBe("2031");
    expect(tr.worst.reason).toContain("EP3494972B1");

    const eu = rows.find((r) => r.key === "EU")!;
    expect(eu.best.date).toBe("2034-07-01");
    // A finally revoked patent (EP9999999) does not count.
    expect(eu.worst).toMatchObject({ date: "2038" });
    expect(eu.worst.reason).toContain("EP3694522B1");
  });

  it("uses EMA market protection when it is later", () => {
    const rows = genericEntry({
      record: { ...record, eu: { molecule: date("2025-01-01"), dataProtection: none } },
      today: "2026-12-08",
      ema: {
        reference: { name: "Dovato" } as never,
        dataExclusivityEnd: "2027-07-01",
        marketProtectionEnd: "2029-07-01",
        marketProtectionMaxEnd: "2030-07-01",
        orphan: [],
        medicines: [],
        generics: 0,
      },
    });
    expect(rows.find((r) => r.key === "EU")!.best).toEqual({ date: "2029-07-01", reason: "Market protection · Dovato + 10 years" });
  });

  it("says 'now' when nothing runs any more", () => {
    const rows = genericEntry({
      record: { ...record, tr: { molecule: none, dataProtection: none }, patents: [] },
      today: "2026-12-08",
    });
    expect(rows.find((r) => r.key === "TR")!.best.date).toBeNull();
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

  it("counts patents with unstated TR status in the TR worst case", () => {
    const rows = genericEntry({
      record: { ...record, tr: { molecule: none, dataProtection: none }, patents: [patent("EP5", "2039-01-01", "Formulation", { tr_validity: "unknown" })] },
      today: "2026-12-08",
    });
    expect(rows.find((r) => r.key === "TR")!.worst).toMatchObject({ date: "2039-01-01", reason: "EP5 · Formulation (TR status not stated)" });
  });

  it("shows Canada only once the patent families are in", () => {
    expect(genericEntry({ record, today: "2026-12-08", family: null }).some((r) => r.key === "CA")).toBe(false);
  });
});
