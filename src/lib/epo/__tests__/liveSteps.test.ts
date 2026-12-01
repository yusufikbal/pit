/**
 * Regression test with the procedural steps returned by the live OPS service
 * for EP2962690 (from /api/health?check=1&detail=1, 01.12.2026).
 */
import { describe, expect, it } from "vitest";
import { getDemo } from "../../demo";
import { normalizePatentNumber } from "../../patentNumber";
import { buildPatentResult } from "../../services/buildResult";
import type { RawProceduralStep } from "../registerModel";

const step = (code: string, phase: string, text: string, dates: [string, string][]): RawProceduralStep => ({
  id: `STEP_${code}_${dates[0][1]}`,
  code,
  phase,
  texts: [{ type: "STEP_DESCRIPTION", text }],
  dates: dates.map(([type, date]) => ({ type, date })),
  result: null,
  extras: {},
});

const LIVE_STEPS: RawProceduralStep[] = [
  step("REVO", "opposition", "Revocation of the patent", [["DATE_EFFECTIVE", "2024-11-20"], ["DATE_OF_DISPATCH", "2025-01-20"]]),
  step("OBSO", "opposition", "Invitation to proprietor to file observations on the notice of opposition", [["DATE_OF_DISPATCH", "2019-12-10"], ["DATE_OF_REPLY", "2020-08-19"]]),
  step("IDOP", "opposition", "Interlocutory decision in opposition", [["DATE_OF_DISPATCH", "2022-01-19"]]),
  step("ORAL", "opposition", "Oral proceedings", [["DATE_OF_REQUEST", "2021-12-01"], ["DATE_OF_DISPATCH", "2022-01-19"]]),
  step("ORAL", "appeal-in-opposition", "Oral proceedings", [["DATE_OF_REQUEST", "2024-11-19"]]),
  step("ORAL", "examination", "Oral proceedings", [["DATE_OF_REQUEST", "2018-03-23"], ["DATE_OF_DISPATCH", "2018-04-03"]]),
];

function liveLike() {
  const raw = getDemo("EP2962690")!.raw();
  raw.proceduralSteps = LIVE_STEPS;
  raw.petitions = []; // not present in the live biblio data
  raw.events = [];
  return buildPatentResult(raw, normalizePatentNumber("EP2962690"), {
    query: "EP2962690",
    dataSource: "epo-ops",
    constituents: [],
    now: new Date("2026-12-01T12:00:00Z"),
  });
}

describe("live OPS procedural steps (EP2962690)", () => {
  it("REVO after a Board revocation is not an Opposition Division decision", () => {
    const r = liveLike();
    expect(r.oppositions?.decisions).toHaveLength(1);
    expect(r.oppositions?.decisions[0]).toMatchObject({ date: "2022-01-19", outcome: "maintained-amended" });
    expect(r.status.code).toBe("FINALLY_REVOKED");
    expect(r.status.reasoning[0]).toMatch(/2022-01-19/);
  });

  it("ORAL: DATE_OF_REQUEST is the hearing, DATE_OF_DISPATCH the minutes; examination hearings are ignored", () => {
    const r = liveLike();
    expect(r.oppositions?.oralProceedings).toEqual([expect.objectContaining({ date: "2021-12-01", state: "held" })]);
    expect(r.appeals[0].oralProceedings[0]).toMatchObject({ date: "2024-11-19" });
    expect(r.timeline.some((e) => /summons/i.test(e.title))).toBe(false);
    expect(r.timeline.some((e) => e.date.startsWith("2018"))).toBe(false);
  });

  it("OBSO: the reply date is the proprietor's response", () => {
    const r = liveLike();
    expect(r.oppositions?.proprietorResponseDate).toBe("2020-08-19");
    expect(r.timeline.find((e) => e.type === "PROPRIETOR_RESPONSE")?.date).toBe("2020-08-19");
  });
});
