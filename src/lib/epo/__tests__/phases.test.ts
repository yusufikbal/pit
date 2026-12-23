import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { relationOf } from "../../latin/buildLatin";
import type { FamilyMember, LegalEvent, PatentFamily } from "../familyParser";
import { epApplicationEpodoc, epPhaseIn, phaseEntries, withEpPhase, withReportedPhases } from "../phases";

const ev = (code: string, description: string, ...fields: string[]): LegalEvent => ({
  code, country: "WO", description, date: "2026-07-01", influence: null, text: fields.map((f) => `WO  2024061750W  2026-07-01${code}  ${description} ${f}`),
});
const entry = (cc: string, no: string, code = "WWE", desc = "WIPO INFORMATION: ENTRY INTO NATIONAL PHASE") => ev(code, desc, `Ref Document Number ${no}`, `Country of Ref Document ${cc}`);
const IN = { country: "IN", docNumber: "202321079999", kind: "A", date: "2023-11-24" };
const wo = (legal: LegalEvent[] = [], app = { country: "IB", docNumber: "2024061750", kind: "W" }): FamilyMember => ({
  familyId: "1", publication: { country: "WO", docNumber: "2025109499", kind: "A1", date: "2025-05-30" }, application: { ...app, date: "2024-11-22" }, priorities: [IN], legal,
});
const fam = (...members: FamilyMember[]): PatentFamily => ({ totalResultCount: members.length, legalRequested: true, members });

describe("phases of a PCT application", () => {
  it("reads the offices WIPO reported, not designations or non-entries", () => {
    const list = phaseEntries([
      wo([
        ev("121", "EP: THE EPO HAS BEEN INFORMED BY WIPO THAT EP WAS DESIGNATED IN THIS APPLICATION", "Ref Document Number 24822345", "Country of Ref Document EP"),
        ev("NENP", "NON-ENTRY INTO THE NATIONAL PHASE IN:", "Ref Country Code DE"),
        entry("EP", "2024822345"),
        ev("ENP", "ENTRY INTO THE NATIONAL PHASE IN:", "Ref Document Number 3290001", "Country of Ref Document CA", "Effective DATE 20260520"),
        entry("CA", "3290000"),
      ]),
    ]);
    expect(list.map((e) => [e.country, e.number])).toEqual([["EP", "2024822345"], ["CA", "3290000"]]);
  });

  it("writes EP application numbers the way the EPO expects", () => {
    for (const n of ["2024822345", "24822345", "24822345.3", "EP24822345"]) expect(epApplicationEpodoc(n)).toBe("EP20240822345");
    expect(epApplicationEpodoc("4770616")).toBeNull();
  });

  it("finds the EP publication in a real Register record by WO number or PCT application, and only there", () => {
    const xml = readFileSync(new URL("../__fixtures__/register-biblio-ep4303979.xml", import.meta.url), "utf8");
    expect(epPhaseIn(xml, "2023225799", null)).toMatchObject({ docNumber: "4303979", application: "22926312", kind: "B1" });
    expect(epPhaseIn(xml, "0000000000", "CN2022-94497")).toMatchObject({ docNumber: "4303979" });
    expect(epPhaseIn(xml, "2025109499", "IB2024-61750")).toBeNull();
  });

  it("an EP or national phase is the same filing whichever way the PCT number is written", () => {
    const ep = (p: { country: string; docNumber: string; kind: string }): FamilyMember => ({
      familyId: "1", publication: { country: "EP", docNumber: "4770616", kind: "A1", date: "2026-09-30" }, application: { country: "EP", docNumber: "24822345", kind: "A", date: "2024-11-22" }, priorities: [IN, { ...p, date: "2024-11-22" }], legal: [],
    });
    for (const app of [{ country: "IB", docNumber: "2024061750", kind: "W" }, { country: "WO", docNumber: "2024IB61750", kind: "W" }])
      for (const p of [{ country: "IB", docNumber: "2024061750", kind: "W" }, { country: "WO", docNumber: "2024IB61750", kind: "W" }]) expect(relationOf(ep(p), [wo([], app)])).toBe("direct");
    expect(relationOf(ep({ country: "IB", docNumber: "2024061751", kind: "W" }), [wo()])).toBe("related");
  });

  it("adds missing phases as the same filing and leaves known ones alone", () => {
    const w = wo([entry("CA", "3290000"), entry("CR", "CR2026-000123"), entry("JP", "2026530000")]);
    const f = withEpPhase(fam(w), w, { docNumber: "4770616", kind: "A1", date: "2026-09-30", application: "24822345", status: null });
    const ep = f.members.at(-1)!;
    expect(relationOf(ep, [w])).toBe("direct");
    expect(ep.application?.date).toBe("2024-11-22");
    const all = withReportedPhases(f, [w], ["CA", "CR"], (m) => relationOf(m, [w]) === "direct");
    expect(all.members.map((m) => `${m.publication.country}${m.publication.docNumber}`)).toEqual(["WO2025109499", "EP4770616", "CA3290000", "CR2026-000123"]);
    // Asked again, nothing is added twice.
    expect(withReportedPhases(all, [w], ["CA", "CR"], (m) => relationOf(m, [w]) === "direct").members).toHaveLength(4);
  });
});
