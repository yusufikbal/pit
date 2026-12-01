import { describe, expect, it } from "vitest";
import { claimsNotice, claimVersions, defaultClaimVersion } from "../claimVersions";
import type { PatentPublication } from "../types";

const pub = (kind: string, date: string): PatentPublication => ({ number: `EP2962690${kind}`, kind, date, bulletin: null });

describe("claimVersions", () => {
  it("marks the latest B publication and supersedes the earlier ones", () => {
    const v = claimVersions([pub("A1", "2016-01-06"), pub("A3", "2016-03-01"), pub("B1", "2019-03-13"), pub("B2", "2023-05-10")], "MAINTAINED_AS_AMENDED");
    expect(v.map((x) => [x.kind, x.state])).toEqual([
      ["A1", "superseded"],
      ["B1", "superseded"],
      ["B2", "latest"],
    ]); // A3 (search report) carries no claims
    expect(defaultClaimVersion(v)?.kind).toBe("B2");
    expect(claimsNotice(v, "MAINTAINED_AS_AMENDED")).toMatch(/B2 claims replace/);
  });

  it("flags the granted text of a finally revoked patent", () => {
    const v = claimVersions([pub("A1", "2016-01-06"), pub("B1", "2019-03-13")], "FINALLY_REVOKED");
    expect(v.at(-1)).toMatchObject({ kind: "B1", state: "revoked", label: "As granted" });
    expect(claimsNotice(v, "FINALLY_REVOKED")).toMatch(/reference only/);
  });

  it("warns when maintained as amended but no B2 is published yet", () => {
    const v = claimVersions([pub("B1", "2019-03-13")], "MAINTAINED_AS_AMENDED");
    expect(claimsNotice(v, "MAINTAINED_AS_AMENDED")).toMatch(/not the maintained text/);
  });

  it("application claims before grant", () => {
    const v = claimVersions([pub("A1", "2024-01-10")], "UNDER_EXAMINATION");
    expect(v[0]).toMatchObject({ state: "application", label: "Application as published" });
    expect(defaultClaimVersion(v)?.kind).toBe("A1");
    expect(claimsNotice(v, "UNDER_EXAMINATION")).toMatch(/amended before grant/);
  });
});
