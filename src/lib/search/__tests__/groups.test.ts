import { describe, expect, it } from "vitest";
import { routeQuery } from "../router";

const targetsOf = (q: string) => {
  const r = routeQuery(q) as { targets?: string[] };
  return r.targets ?? [];
};

describe("country groups in questions", () => {
  it("Eastern Europe and Central America words pick their group, not the EU", () => {
    expect(targetsOf("semaglutide doğu avrupa veri koruma ne zaman bitiyor?")).toEqual(["EEU"]);
    expect(targetsOf("semaglutide polonya patent ne zaman bitiyor?")).toEqual(["EEU"]);
    expect(targetsOf("semaglutide orta amerika patent ne zaman bitiyor?")).toEqual(["CAM"]);
    expect(targetsOf("semaglutide avrupa patent ne zaman bitiyor?")).toEqual(["EU"]);
  });
});
