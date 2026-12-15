import { mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { buildLibrary, diffLibraries } from "../build";
import type { LibraryRecord } from "../model";
import { parseLibraryRows, parsePatentLine, parseProtection, splitTitle } from "../parse";
import { sameIngredient, searchLibrary, suggest } from "../search";
import { patentTrLabel, protectionState, regionSummary } from "../status";
import { excelSerialToIso, readXlsx } from "../xlsx";

/** Synthetic workbook in the library's format (invented names and numbers). */
const SAMPLE = new Uint8Array(readFileSync(path.join(__dirname, "../__fixtures__/library-sample.xlsx")));

let records: LibraryRecord[] = [];
beforeAll(() => {
  records = parseLibraryRows(readXlsx(SAMPLE).rows).records;
});

describe("readXlsx", () => {
  it("reads the first sheet with shared strings, line breaks and date serials", () => {
    const { sheetName, rows } = readXlsx(SAMPLE);
    expect(sheetName).toBe("query (1)");
    expect(rows[0][0]).toBe("Title");
    expect(String(rows[1][6])).toContain("\n");
    expect(typeof rows[1][8]).toBe("number");
    expect(excelSerialToIso(rows[1][8] as number)).toBe("2026-06-24");
  });

  it("rejects files that are not workbooks", () => {
    expect(() => readXlsx(new TextEncoder().encode("not a zip"))).toThrow(/not an Excel workbook/);
  });
});

describe("parseLibraryRows", () => {
  it("reads every titled row, protection cells and report fields", () => {
    expect(records.map((r) => r.title)).toEqual(["Alphamab + Betavir + Gammacin", "Betavir", "Gammacin", "Deltacort (DELTA-X)", "Epsilon Sodium"]);
    const [combo, betavir, gammacin, deltacort, epsilon] = records;
    expect(combo.ingredients).toEqual(["Alphamab", "Betavir", "Gammacin"]);
    expect(combo.tr.molecule).toMatchObject({ kind: "date", date: "2031-01-24" });
    expect(combo.earliestLaunch).toMatchObject({ kind: "date", date: "2031-01-25", note: "Comb" });
    expect(combo.reportTypes).toEqual(["Ön Rapor"]);
    expect(combo.reportDate).toBe("2026-06-24");
    expect(betavir.reportTypes).toEqual(["FTO", "Ön Rapor"]);
    expect(betavir.eu.dataProtection).toMatchObject({ kind: "date", date: "2030-12-12", note: "orphan" });
    expect(gammacin.tr.molecule.kind).toBe("na");
    expect(gammacin.eu.dataProtection).toMatchObject({ kind: "date", date: "2026-09-26", marked: true });
    expect(gammacin.remarks).toEqual(["Kısıtlayıcı patente rastlanmamıştır."]);
    expect(deltacort.aliases).toEqual(["DELTA-X"]);
    expect(deltacort.tr.molecule.kind).toBe("invalid");
    expect(epsilon.tr.dataProtection).toMatchObject({ kind: "date", date: "2027-03-21" });
  });

  it("splits titles into ingredients and aliases", () => {
    expect(splitTitle("Abound (Arginine + Glutamine + HMB)")).toEqual({ ingredients: ["Abound"], aliases: ["Arginine", "Glutamine", "HMB"] });
    expect(splitTitle("Sacubitril + Valsartan + Empagliflozin").ingredients).toHaveLength(3);
  });

  it("reports missing columns instead of guessing", () => {
    const r = parseLibraryRows([["Title", "Açıklama"], ["X", ""]]);
    expect(r.errors[0]).toMatch(/Missing column\(s\): Molekül Patenti \(TR\), Veri Koruma \(TR\)/);
  });

  it("parses protection cells", () => {
    expect(parseProtection("02.10.2033 (SPC)")).toMatchObject({ kind: "date", date: "2033-10-02", note: "SPC" });
    expect(parseProtection("*Expired")).toMatchObject({ kind: "expired", marked: true });
    expect(parseProtection("31.02.2030").kind).toBe("other"); // not a real date
    expect(parseProtection(null).kind).toBe("empty");
  });
});

describe("parsePatentLine", () => {
  const one = (l: string) => parsePatentLine(l)[0];

  it("TR validation number → valid in TR; year, subject", () => {
    expect(one("TR2018/11111T4 - EP1111111B1 (2031): Alphamab - Betavir Kombinasyon")).toMatchObject({
      ep: "EP1111111B1",
      tr: "TR2018/11111T4",
      tr_validity: "validated",
      expiry: { year: 2031, spc: false },
      subject: "Alphamab - Betavir Kombinasyon",
    });
  });

  it("status words and their spellings", () => {
    expect(one("Possibly will be valid in TR - EP3333333A1 (2041): X").tr_validity).toBe("possibly");
    expect(one("Possbly will be valid in TR - EP5555555A1 (2040): X").tr_validity).toBe("possibly");
    expect(one("Invalid in TR - EP4444444B1 (2032 - SPC): X")).toMatchObject({ tr_validity: "invalid", expiry: { year: 2032, spc: true } });
    expect(one("TR Invalid - EP9999999B1 (2029) : X").tr_validity).toBe("invalid");
    expect(one("TR2011/10270T4 (Expired) - EP1776142B3 (2030): Molekül").tr_validity).toBe("expired");
    expect(one("EP1087980B1 :  Molekül").tr_validity).toBe("unknown");
  });

  it("flags, TR/EU dates and subjects written in other ways", () => {
    expect(one("WO2009123456A1 (Withdrawn): Treatment")).toMatchObject({ wo: "WO2009123456A1", flag: "withdrawn" });
    expect(one("EP8888888B1 - RLD dosage-regimen patent has been revoked.")).toMatchObject({ flag: "revoked", subject: "RLD dosage-regimen patent has been revoked." });
    expect(one("TR2015/02017T4 - EP7777777B1 (TR: 2028, EU: 2033): An antibody.").expiry).toMatchObject({ tr: "2028", eu: "2033", year: 2033 });
    expect(one("TR2019/13031T4 (2035) - EP6666666 (2040): Molekül Patenti").expiry).toMatchObject({ tr: "2035", year: 2040 });
    expect(one("EP4616851 - WO2025190943A1 (Withdrawn) : Kombinasyon patenti")).toMatchObject({ ep: "EP4616851", wo: "WO2025190943A1", flag: "withdrawn" });
    expect(one("TR2012/03438T4 - EP2164492B1 (Geçersiz) : 1.5 mg").flag).toBe("invalid");
    expect(one("TR2024/002052T4 - EP3494972B1 (Valid in TR, 2031): Kombinasyon) - Hükümsüz kılındı, temyizde.")).toMatchObject({
      flag: "revoked-appeal",
      tr_validity: "validated",
      expiry: { year: 2031 },
    });
    expect(one("TR2009/05310T4 - EP1519731B1 (Revoked) : Combination").flag).toBe("revoked");
  });

  it("several patents on one line", () => {
    const ve = parsePatentLine("TR2023/000424T4 - EP3678649B1 ve EP4483958A3 (2039): Formülasyon");
    expect(ve.map((p) => [p.ep, p.tr, p.expiry.year])).toEqual([
      ["EP3678649B1", "TR2023/000424T4", 2039],
      ["EP4483958A3", null, 2039],
    ]);
    const dash = parsePatentLine("Pozoloji Patentleri: EP3978002A1 (Possibly Valid in TR until 2033) - EP2964233B1 (Valid in TR until 2033)");
    expect(dash.map((p) => [p.ep, p.tr_validity, p.subject])).toEqual([
      ["EP3978002A1", "possibly", "Pozoloji Patentleri"],
      ["EP2964233B1", "validated", "Pozoloji Patentleri"],
    ]);
    expect(parsePatentLine("Pemafibrate: EP3903780A1 (2039), EP3903781A1 (2039)").map((p) => p.ep)).toEqual(["EP3903780A1", "EP3903781A1"]);
  });

  it("lines without a patent number are not patents", () => {
    expect(parsePatentLine("Kısıtlayıcı patente rastlanmamıştır.")).toEqual([]);
  });
});

describe("search", () => {
  it("ingredient names: salts, forms and endings, but never another drug of the same class", () => {
    expect(sameIngredient("Lamivudin", "lamivudine")).toBe(true);
    expect(sameIngredient("Ivermectine", "ivermectin")).toBe(true);
    expect(sameIngredient("amlodipine besylate", "Amlodipine")).toBe(true);
    expect(sameIngredient("Semaglutide - Injection", "semaglutide")).toBe(true);
    expect(sameIngredient("dolutegravr", "dolutegravir")).toBe(true);
    expect(sameIngredient("empagliflozin", "dapagliflozin")).toBe(false);
    expect(sameIngredient("losartan", "valsartan")).toBe(false);
    expect(sameIngredient("insulin", "insulin icodec")).toBe(false);
  });

  it("groups exact matches, combinations and single ingredients", () => {
    const one = searchLibrary(records, "betavir");
    expect(one.map((h) => [h.kind, h.record.title])).toEqual([
      ["exact", "Betavir"],
      ["combination", "Alphamab + Betavir + Gammacin"],
    ]);
    const combo = searchLibrary(records, "gammacin + betavir");
    expect(combo.map((h) => [h.kind, h.record.title])).toEqual([
      ["combination", "Alphamab + Betavir + Gammacin"],
      ["component", "Betavir"],
      ["component", "Gammacin"],
    ]);
    expect(searchLibrary(records, "epsilon").map((h) => h.record.title)).toEqual(["Epsilon Sodium"]);
    expect(searchLibrary(records, "DELTA-X").map((h) => h.record.title)).toEqual(["Deltacort (DELTA-X)"]);
  });

  it("patent numbers and free text", () => {
    const p = searchLibrary(records, "EP 1111111");
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ kind: "patent", record: { title: "Alphamab + Betavir + Gammacin" } });
    expect(p[0].patents?.map((x) => x.ep)).toEqual(["EP1111111B1"]);
    expect(searchLibrary(records, "TR2019/13031").map((h) => h.record.title)).toEqual(["Gammacin"]);
    expect(searchLibrary(records, "osteoporosis").map((h) => [h.kind, h.record.title])).toEqual([["text", "Betavir"]]);
    expect(searchLibrary(records, "nothing-like-this")).toEqual([]);
  });

  it("suggestions while typing", () => {
    expect(suggest(records, "gam")).toEqual(["Gammacin", "Alphamab + Betavir + Gammacin"]);
  });
});

describe("status", () => {
  const today = "2026-12-08";
  it("dates in the past have ended; the latest running protection is the status", () => {
    const [combo, betavir, gammacin, deltacort] = records;
    expect(protectionState(combo.tr.molecule, today)).toBe("active");
    expect(regionSummary(combo, "TR", today)).toEqual({ until: "2031-01-24", by: ["Molecule patent"], none: false });
    expect(regionSummary(betavir, "EU", today)).toEqual({ until: "2030-12-12", by: ["Data protection"], none: false });
    expect(regionSummary(gammacin, "TR", today)).toEqual({ until: null, by: [], none: true });
    expect(regionSummary(deltacort, "TR", today).none).toBe(true);
    expect(regionSummary(gammacin, "EU", "2027-01-01")).toEqual({ until: "2033-10-01", by: ["Molecule patent"], none: false });
  });

  it("TR labels", () => {
    expect(patentTrLabel(records[0].patents[0])).toBe("Valid in TR");
    expect(patentTrLabel(records[0].patents[2])).toBe("May be validated in TR");
  });
});

describe("buildLibrary and upload", () => {
  it("builds a versioned library and reports the differences", () => {
    const a = buildLibrary(SAMPLE, { fileName: "lib.xlsx", user: "ertem", now: new Date("2026-12-08T10:00:00Z") }, null);
    expect(a.ok).toBe(true);
    expect(a.library?.meta).toMatchObject({ version: 1, records: 5, updatedBy: "ertem", fileName: "lib.xlsx" });
    expect(a.diff?.added).toHaveLength(5);
    const changed = a.library!.records.map((r) => (r.title === "Betavir" ? { ...r, notes: r.notes + "\nX" } : r)).filter((r) => r.title !== "Gammacin");
    const d = diffLibraries(a.library!.records, [...changed, { ...changed[0], title: "New Drug" }]);
    expect(d).toEqual({ added: ["New Drug"], removed: ["Gammacin"], changed: ["Betavir"] });
    const b = buildLibrary(new TextEncoder().encode("x"), { fileName: "x.xlsx", user: "u" }, a.library);
    expect(b.ok).toBe(false);
  });

  it("POST /api/library/upload: preview does not save; publish saves; signed-in only", async () => {
    process.env.PIT_LIBRARY_DIR = mkdtempSync(path.join(os.tmpdir(), "pit-lib-"));
    process.env.PIT_AUTH_USER = "ertem";
    process.env.PIT_SESSION_SECRET = "test-secret-0123456789-abcdefghijklmnopqrstuvwxyz";
    const { signSession } = await import("../../auth/session");
    const { clearLibraryCache, loadLibrary } = await import("../store");
    const { POST } = await import("../../../app/api/library/upload/route");
    const { NextRequest } = await import("next/server");
    clearLibraryCache();
    const now = Math.floor(Date.now() / 1000);
    const token = await signSession({ u: "ertem", iat: now, exp: now + 3600 }, process.env.PIT_SESSION_SECRET!);
    const req = (mode: string, cookie = true) => {
      const fd = new FormData();
      fd.append("file", new File([SAMPLE], "Patent_Kutuphanesi.xlsx"));
      return new NextRequest(`http://pit.test/api/library/upload?mode=${mode}`, {
        method: "POST",
        body: fd,
        headers: { host: "pit.test", origin: "http://pit.test", ...(cookie ? { cookie: `pit_session=${token}` } : {}) },
      });
    };
    expect((await POST(req("preview", false))).status).toBe(401);
    const preview = await (await POST(req("preview"))).json();
    expect(preview).toMatchObject({ ok: true, mode: "preview", data: { records: 5 } });
    expect(await loadLibrary()).toBeNull();
    const pub = await (await POST(req("publish"))).json();
    expect(pub.data.meta).toMatchObject({ version: 1, updatedBy: "ertem" });
    clearLibraryCache();
    expect((await loadLibrary())?.records).toHaveLength(5);
    const again = await (await POST(req("publish"))).json();
    expect(again.data.meta.version).toBe(2);
    expect(again.data.diff).toEqual({ added: [], removed: [], changed: [] });
  });
});

describe("library storage credentials", () => {
  it("accepts a read-write token, an OIDC store id, or a custom prefix", async () => {
    const { blobAuth, storageMode } = await import("../store");
    const keep = { ...process.env };
    for (const k of Object.keys(process.env)) if (/BLOB|_READ_WRITE_TOKEN$|_STORE_ID$/.test(k)) delete process.env[k];
    expect(blobAuth()).toBeNull();
    process.env.BLOB_STORE_ID = "store_abc";
    expect(blobAuth()).toEqual({ storeId: "store_abc" });
    expect(storageMode()).toBe("blob");
    delete process.env.BLOB_STORE_ID;
    process.env.PIT_LIBRARY_READ_WRITE_TOKEN = "vercel_blob_rw_xyz_123";
    expect(blobAuth()).toEqual({ token: "vercel_blob_rw_xyz_123" });
    process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_main";
    expect(blobAuth()).toEqual({ token: "vercel_blob_rw_main" });
    process.env = keep;
  });
});

describe("parsePatentLine: status and date after the number", () => {
  it.each([
    ["EP3421470B1 - Valid in TR until 21.11.2032 - RLD Tuz Patenti", "validated", "2032-11-21", "RLD Tuz Patenti"],
    ["WO2025132065A1 - Possibly Valid until 13.12.2044 - Yeni Pozoloji için Patent Başvurusu", "possibly", "2044-12-13", "Yeni Pozoloji için Patent Başvurusu"],
    ["EP3525779B1 - Invalid in TR, Valid in EU until 05.10.2037 - Finerenone ve Vericiguat Kombinasyonu", "invalid", "2037-10-05", "Finerenone ve Vericiguat Kombinasyonu"],
  ])("%s", (line, validity, date, subject) => {
    const p = parsePatentLine(line)[0];
    expect(p.tr_validity).toBe(validity);
    expect(p.expiry.date).toBe(date);
    expect(p.subject).toBe(subject);
  });
});

describe("splitTitle: dashes", () => {
  it.each([
    ["Olopatadine - Mometasone", ["Olopatadine", "Mometasone"], []],
    ["Perindopril - Amlodipine - Indapamide", ["Perindopril", "Amlodipine", "Indapamide"], []],
    ["Fluticasone -  Albuterol", ["Fluticasone", "Albuterol"], []],
    ["Semaglutide - Injection", ["Semaglutide"], ["Injection"]],
    ["L-Acetylleucine", ["L-Acetylleucine"], []],
    ["Fosravuconazole L-Lysine Ethanolate", ["Fosravuconazole L-Lysine Ethanolate"], []],
  ])("%s", (title, ingredients, aliases) => {
    expect(splitTitle(title)).toEqual({ ingredients, aliases });
  });
});

describe("salts", () => {
  it("matches Orange Book names with their salts", async () => {
    const { sameIngredient } = await import("../search");
    expect(sameIngredient("Mometasone", "MOMETASONE FUROATE")).toBe(true);
    expect(sameIngredient("Fluticasone", "FLUTICASONE PROPIONATE")).toBe(true);
    expect(sameIngredient("Vilanterol", "VILANTEROL TRIFENATATE")).toBe(true);
    expect(sameIngredient("Fluticasone", "Mometasone")).toBe(false);
  });
});

describe("case 4: duplicate patents in the notes", () => {
  it("merges the same EP named twice, keeping both assessment lines", async () => {
    const { mergeDuplicatePatents, parsePatentLine } = await import("../parse");
    const merged = mergeDuplicatePatents([
      ...parsePatentLine("EP4054620 (05.11.2040): Alzheimer labelda yer almadığından, ihlal yok."),
      ...parsePatentLine("EP4054620 (05.11.2040): Alzheimer tedavisinde Semaglutide kullanımı."),
      ...parsePatentLine("EP4414031 (05.11.2040): Mild cognitive impairment"),
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0].ep).toBe("EP4054620");
    expect(merged[0].lines).toHaveLength(2);
    expect(merged[0].subject).toContain("ihlal yok");
    expect(merged[0].subject).toContain("Alzheimer tedavisinde");
  });
});
