import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { TEMP_READ_UNTIL, tempReadAllowed, tempReadOpsPath } from "../tempRead";

const key = "k".repeat(43);
const hash = createHash("sha256").update(key).digest("hex");
const before = TEMP_READ_UNTIL - 1;

describe("temporary EPO read access", () => {
  it("accepts only the right key, and only until the end date", async () => {
    expect(await tempReadAllowed(`Bearer ${key}`, before, hash)).toBe(true);
    expect(await tempReadAllowed(`Bearer ${"x".repeat(43)}`, before, hash)).toBe(false);
    expect(await tempReadAllowed(`Bearer ${key}`, before)).toBe(false);
    expect(await tempReadAllowed(null, before, hash)).toBe(false);
    expect(await tempReadAllowed(`Bearer ${key}`, TEMP_READ_UNTIL, hash)).toBe(false);
  });
  it("allows three look-ups with strict numbers and nothing else", () => {
    expect(tempReadOpsPath("legal", "EP1234567")).toBe("/rest-services/legal/publication/epodoc/EP1234567");
    expect(tempReadOpsPath("claims", "WO2020123456")).toBe("/rest-services/published-data/publication/epodoc/WO2020123456/claims");
    for (const [k, n] of [["legal", "WO2020123456"], ["claims", "EP1234567/../x"], ["family", "EP1234567"], ["register", ""], [null, null]] as const)
      expect(tempReadOpsPath(k, n)).toBeNull();
  });
});
