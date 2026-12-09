import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("pctKey", () => {
  it("reads PCT application numbers in docdb, epodoc and original order", async () => {
    const { pctKey } = await import("../familyService");
    expect(pctKey("EP2014068913")).toBe("EP2014-68913");
    expect(pctKey("2014EP68913")).toBe("EP2014-68913");
    expect(pctKey("WO2014EP068913")).toBe("EP2014-68913");
    expect(pctKey("US2000010199")).toBe("US2000-10199");
  });
});
