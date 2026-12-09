import { describe, expect, it } from "vitest";
import { extractNumbers } from "../batchNumbers";

describe("extractNumbers", () => {
  it("reads EP / WO numbers from pasted library cells and skips TR numbers", () => {
    const text = `"TR2020/16060T4

EP3174875B1
(No opposition filed within time limit)"
"Possibly will be valid in TR.

EP3784668A1
(Examination is in progress)"
"Possibly will be valid in TR.

WO2024213163A1
(The international publication has been made)"
EP3174875B1 PCT/EP2014/068913`;
    const r = extractNumbers(text);
    expect(r.numbers).toEqual(["EP3174875B1", "EP3784668A1", "WO2024213163A1", "PCT/EP2014/068913"]);
    expect(r.skipped).toEqual(["TR2020/16060T4"]);
  });
});
