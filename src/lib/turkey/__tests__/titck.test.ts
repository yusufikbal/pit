import { describe, expect, it } from "vitest";
import { innKey, parseTitckRows, trBrand, trProductsFor } from "../titck";

const rows = [
  ["RUHSATLI BEŞERİ TIBBİ ÜRÜNLER LİSTESİ"],
  ["SIRA NO", "BARKOD", "ÜRÜN ADI", "ETKİN MADDE", "ATC KODU", "RUHSAT SAHİBİ", "RUHSAT TARİHİ", "RUHSAT NUMARASI", "DEĞİŞİKLİK", "x", "DEĞİŞİKLİK TARİHİ", "RUHSATI ASKIDA OLMAYAN ÜRÜN: 0", "ASKIYA ALINMA TARİHİ"],
  [1, 1, "OZEMPİC 0,25 MG ENJEKSİYONLUK ÇÖZELTİ İÇEREN KULLANIMA HAZIR KALEM, 1 ADET", "Semaglutid", "A10BJ06", "NOVO NORDİSK", 44698, "2022/271", "", "", "", 0, ""],
  [2, 2, "RYBELSUS 3 MG TABLET, 30 ADET", "Semaglutid", "A10BJ06", "NOVO NORDİSK", 44923, "2022/813", "", "", "", 0, ""],
  [3, 3, "ONADRON 0.75 MG TABLET, 20 TABLET", "dekzametazon", "H02AB02", "MENARİNİ", "1960-10-01", "55/44", "", "", "", 1, ""],
] as never;

describe("TİTCK licensed products", () => {
  const list = parseTitckRows(rows);
  it("reads the rows under the header", () => {
    expect(list).toHaveLength(3);
    expect(list[0]).toMatchObject({ inn: ["Semaglutid"], holder: "NOVO NORDİSK", licensed: "2022-05-17", suspended: false });
    expect(list[2].suspended).toBe(true);
  });
  it("matches English and Turkish INN spellings", () => {
    expect(innKey("Semaglutide")).toBe(innKey("Semaglutid"));
    expect(innKey("Dexamethasone")).toBe(innKey("dekzametazon"));
    expect(innKey("Cariprazine")).toBe(innKey("Kariprazin"));
  });
  it("filters by dosage form", () => {
    expect(trProductsFor(["Semaglutide"], "injectable", list).map((p) => trBrand(p.name))).toEqual(["OZEMPİC"]);
    expect(trProductsFor(["Semaglutide"], "oral", list).map((p) => trBrand(p.name))).toEqual(["RYBELSUS"]);
    expect(trProductsFor(["Semaglutide"], null, list)).toHaveLength(2);
  });
});
