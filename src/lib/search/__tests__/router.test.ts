import { describe, expect, it } from "vitest";
import { routeQuery } from "../router";

describe("search router: one box, three modules", () => {
  it.each(["EP3689365B1", "WO2006097537", "PCT/EP2021/053809", "US8129343", "PI 0607762-5", "BR112022013795", "CA2926129C"])("%s → Patent Search", (q) => {
    expect(routeQuery(q).module).toBe("patent");
  });

  it.each(["Semaglutide", "Ozempic", "Semaglutide - Injection", "Ruxolitinib Cream", "Olopatadine - Mometasone"])("%s → Drug Search", (q) => {
    expect(routeQuery(q)).toEqual({ module: "drug", query: q });
  });

  it("semaglutide tr ne zaman bitecek → Advisor (Türkiye, expiry)", () => {
    expect(routeQuery("semaglutide tr ne zaman bitecek")).toMatchObject({ module: "advisor", drug: "semaglutide", targets: ["TR"], intents: ["expiry"] });
  });

  it("Turkish suffixes and several intents", () => {
    expect(routeQuery("Apixaban Türkiye'de SPC var mı?")).toMatchObject({ module: "advisor", drug: "apixaban", targets: ["TR"], intents: ["spc"] });
    expect(routeQuery("resmetirom avrupa veri koruması ne zaman bitiyor")).toMatchObject({ drug: "resmetirom", targets: ["EU"], intents: ["dataProtection", "expiry"] });
  });

  it("English questions; no country → the selected targets", () => {
    expect(routeQuery("When does the molecule patent of dolutegravir expire in Brazil?")).toMatchObject({ drug: "dolutegravir", targets: ["LA"] });
    expect(routeQuery("is there a product for finerenone", ["EU", "US"])).toMatchObject({ drug: "finerenone", targets: ["EU", "US"], intents: ["product"] });
  });
});
