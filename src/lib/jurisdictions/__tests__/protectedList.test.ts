import { describe, expect, it } from "vitest";
import { protectedEntity } from "../dataProtection";

describe("INVIMA protected entities (Colombia)", () => {
  it("protected: the official end date", () => {
    const f = protectedEntity("CO", ["Risankizumab"])!;
    expect(f.state).toBe("date");
    expect(f.date).toBe("2028-03-30");
  });
  it("requested and under study", () => {
    expect(protectedEntity("CO", ["Tirzepatide"])!.state).toBe("unknown");
  });
  it("combination matched as a whole", () => {
    expect(protectedEntity("CO", ["Ceftazidime", "Avibactam"])!.state).toBe("date");
  });
  it("not in the list; no list for other countries", () => {
    expect(protectedEntity("CO", ["Semaglutide"])!.state).toBe("none");
    expect(protectedEntity("MX", ["Semaglutide"])).toBeNull();
  });
});
