import { describe, expect, it } from "vitest";
import type { FamilyMember, PatentFamily } from "../../epo/familyParser";
import { buildLatinResult, relationOf } from "../buildLatin";

const ref = (country: string, docNumber: string, date: string | null = null) => ({ country, docNumber, kind: null, date });
const member = (pub: [string, string], app: [string, string, string], priorities: ReturnType<typeof ref>[]): FamilyMember => ({
  familyId: "1",
  publication: ref(pub[0], pub[1]),
  application: ref(app[0], app[1], app[2]),
  priorities,
  legal: [],
});

// EP4106724 is the regional phase of PCT/EP2021/053809; BR112022013795 of the same PCT;
// BR112022013746 of PCT/EP2021/053805, filed the same day from the same first priority.
const prio = ref("EP", "20157669", "2020-02-17");
const pct809 = ref("WO", "2021EP053809", "2021-02-17");
const pct805 = ref("WO", "2021EP053805", "2021-02-17");
const ep = member(["EP", "4106724"], ["EP", "21705539", "2021-02-17"], [prio, pct809]);
const brSame = member(["BR", "112022013795"], ["BR", "112022013795", "2021-02-17"], [prio, pct809]);
const brOther = member(["BR", "112022013746"], ["BR", "112022013746", "2021-02-17"], [prio, pct805]);

describe("case 8: direct counterparts vs related members", () => {
  it("the same PCT application is direct; another PCT application filed the same day is related", () => {
    expect(relationOf(brSame, [ep])).toBe("direct");
    expect(relationOf(brOther, [ep])).toBe("related");
  });
});

describe("case 3 / 6: US term reference", () => {
  it("a US continuation filed later runs from the earliest PCT filing it claims, labelled as an estimate", () => {
    const usCont = member(["US", "2026123456"], ["US", "202618765432", "2026-07-10"], [prio, pct809]);
    const fam: PatentFamily = { totalResultCount: 3, legalRequested: true, members: [ep, usCont] };
    const us = buildLatinResult(fam, "EP4106724", "4106724", new Date("2026-12-15"), "us");
    const a = [...us.direct, ...us.related][0];
    expect(a.termEnd).toBe("2041-02-17");
    expect(a.termBasis).toMatch(/earliest PCT filing date/);
  });

  it("a continuation runs from its US non-provisional parent; a provisional (kind P) does not count", async () => {
    const { termReference } = await import("../buildLatin");
    const cont = member(["US", "2026123456"], ["US", "202618765432", "2026-07-10"], [
      ({ country: "US", docNumber: "201962812345", kind: "P", date: "2019-03-01" } as never),
      ({ country: "US", docNumber: "202016774666", kind: "A", date: "2020-01-28" } as never),
    ]);
    expect(termReference([cont], "US")).toMatchObject({ date: "2020-01-28" });
    expect(termReference([cont], "US").basis).toMatch(/US non-provisional parent/);
    const onlyProvisional = member(["US", "2020999"], ["US", "202016774666", "2020-01-28"], [({ country: "US", docNumber: "201962812345", kind: "P", date: "2019-03-01" } as never)]);
    expect(termReference([onlyProvisional], "US").date).toBe("2020-01-28");
  });
});

describe("PCT national phase term (all countries)", () => {
  it("runs from the international filing date, not the national entry date", async () => {
    const { termReference } = await import("../buildLatin");
    // MX 2022009844 / CO 2022011728: national entry in 08.2022 of PCT/EP2021/053809 (filed 17.02.2021).
    const mx = member(["MX", "2022009844"], ["MX", "2022009844", "2022-08-10"], [prio, pct809]);
    expect(termReference([mx], "MX")).toEqual({ date: "2021-02-17", basis: "international filing date (PCT) + 20 years" });
    // A direct national filing (no PCT) keeps its own filing date.
    const ar = member(["AR", "121530"], ["AR", "P210100411", "2021-02-17"], [prio]);
    expect(termReference([ar], "AR").date).toBe("2021-02-17");
  });
});
