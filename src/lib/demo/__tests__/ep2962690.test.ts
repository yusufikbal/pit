import { describe, expect, it } from "vitest";
import { getDemo, listDemos } from "..";
import { buildManualResult } from "../../manual/buildManualResult";
import { computeDeadlines } from "../../manual/deadlines";
import { resultToManualCase } from "../../manual/fromResult";
import { normalizePatentNumber } from "../../patentNumber";
import { buildPatentResult } from "../../services/buildResult";

const NOW = new Date("2026-11-30T12:00:00Z");
const result = () =>
  buildPatentResult(getDemo("EP2962690")!.raw(), normalizePatentNumber("EP2962690"), {
    query: "EP2962690",
    dataSource: "demo",
    constituents: [],
    now: NOW,
  });

describe("EP2962690 demo (Register extract, 30.11.2026)", () => {
  it("is listed and labelled as a Register extract, not live data", () => {
    const d = listDemos(NOW).find((x) => x.number === "EP2962690")!;
    expect(d.meta.kind).toBe("register-extract");
    expect(d.meta.note).toMatch(/not retrieved live/i);
  });

  it("overview matches the Register printout", () => {
    const r = result();
    expect(r.patent.publicationNumber).toBe("EP2962690B1");
    expect(r.patent.applicationNumber).toBe("EP15177140");
    expect(r.patent.grantDate).toBe("2019-01-16");
    expect(r.patent.oppositionDeadline).toBe("2019-10-16");
    expect(r.patent.priorityDate).toBe("2002-03-20");
    expect(r.patent.proprietors[0].name).toBe("Amgen (Europe) GmbH");
  });

  it("15 opponents; OD interlocutory decision = maintained as amended", () => {
    const r = result();
    expect(r.oppositions?.opponents).toHaveLength(15);
    expect(r.oppositions?.decisions[0]).toMatchObject({ date: "2022-01-19", outcome: "maintained-amended" });
    expect(r.oppositions?.oralProceedings[0]).toMatchObject({ date: "2021-12-01", state: "held" });
    expect(r.oppositions?.proprietorResponseDate).toBe("2020-08-19");
  });

  it("12 appeals merged under T 295/22; Board revoked the patent; final", () => {
    const r = result();
    expect(r.appeals).toHaveLength(1);
    expect(r.appeals[0]).toMatchObject({ caseNumber: "T 295/22", board: "3.3.07", status: "decided" });
    expect(r.appeals[0].filings).toHaveLength(12);
    expect(r.appeals[0].decision?.outcome).toBe("revoked");
    expect(r.status.code).toBe("FINALLY_REVOKED");
    expect(r.petitions[0]).toMatchObject({ number: "R 6/25", petitioner: "Proprietor", status: "decided" });
  });

  it("timeline: register entries are not presented as procedural dates; final decision is red", () => {
    const r = result();
    const entries = r.timeline.filter((e) => e.title.startsWith("Register entry"));
    expect(entries.every((e) => !e.key && /Register entry/.test(e.dateKind))).toBe(true);
    const red = r.timeline.filter((e) => e.tone === "negative").map((e) => e.date);
    expect(red).toEqual(["2024-11-20", "2024-11-20"]);
    expect(r.timeline.find((e) => e.type === "PATENT_MAINTAINED_AS_AMENDED")?.tone).toBe("opposition");
    // only one key "notice of appeal" node for the 12 appeals
    expect(r.timeline.filter((e) => e.type === "NOTICE_OF_APPEAL" && e.key)).toHaveLength(1);
  });

  it("calculated time limits reproduce the real file", () => {
    const { deadlines } = computeDeadlines(resultToManualCase(result()), "2026-11-30");
    const by = (label: RegExp) => deadlines.find((x) => label.test(x.label))!;
    // OD decision dispatched 19.01.2022 → deemed notified 29.01.2022 (10-day rule)
    expect(by(/^Notice of appeal/)).toMatchObject({ dueDate: "2022-03-29", state: "met" });
    // 29.05.2022 is a Sunday → Monday 30.05.2022 (Rule 134(1))
    expect(by(/^Statement of grounds/)).toMatchObject({ rawDate: "2022-05-29", dueDate: "2022-05-30", extended: true, state: "met" });
    // Board decision dispatched 20.01.2025 → petition for review by 20.03.2025; filed 20.03.2025
    expect(by(/^Petition for review/)).toMatchObject({ dueDate: "2025-03-20", state: "met" });
    expect(by(/^End of opposition period/)).toMatchObject({ dueDate: "2019-10-16", state: "met" });
  });

  it("'Edit in manual mode' keeps the classification (12 appeals = one case)", () => {
    const m = buildManualResult(resultToManualCase(result()), NOW);
    expect(m.status.code).toBe("FINALLY_REVOKED");
    expect(m.appeals).toHaveLength(1);
    expect(m.appeals[0].filings).toHaveLength(12);
    expect(m.timeline.filter((e) => e.type === "NOTICE_OF_APPEAL" && e.key)).toHaveLength(1);
  });
});

describe("EP2962690 timeline is not crowded by repeated filings", () => {
  it("one node each for oppositions, appeals and statements of grounds — in both views", () => {
    const r = result();
    for (const type of ["OPPOSITION_FILED", "NOTICE_OF_APPEAL", "STATEMENT_OF_GROUNDS"] as const) {
      expect(r.timeline.filter((e) => e.type === type)).toHaveLength(1);
    }
    expect(r.timeline.find((e) => e.type === "OPPOSITION_FILED")).toMatchObject({ date: "2019-10-03", title: "Oppositions Filed (15)" });
    expect(r.timeline.find((e) => e.type === "NOTICE_OF_APPEAL")).toMatchObject({ date: "2022-02-01", title: "Appeals Filed (12)" });
    // …while the lists keep everything
    expect(r.oppositions?.opponents).toHaveLength(15);
    expect(r.appeals[0].filings).toHaveLength(12);
  });
});
