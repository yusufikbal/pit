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
    expect(protectedEntity("CO", ["Rilatlimab", "Nivolumab"])!.date).toBe("2030-01-29");
    expect(protectedEntity("CO", ["Netupitant", "Palonosetron"])!.state).toBe("unknown");
    // Protection ended in 2024: no longer on the list.
    expect(protectedEntity("CO", ["Ceftazidime", "Avibactam"])!.state).toBe("none");
  });
  it("not in the list; no list for other countries", () => {
    expect(protectedEntity("CO", ["Semaglutide"])!.state).toBe("none");
    expect(protectedEntity("MX", ["Semaglutide"])).toBeNull();
  });
});

describe("SRS protected products (El Salvador)", () => {
  it("finds the ingredient inside the list text, with the official end date", () => {
    expect(protectedEntity("SV", ["Binimetinib"])!.date).toBe("2028-03-09");
    expect(protectedEntity("SV", ["Netarsudil"])!.date).toBe("2031-02-19");
    expect(protectedEntity("SV", ["Semaglutide"])!.state).toBe("none");
  });
});
