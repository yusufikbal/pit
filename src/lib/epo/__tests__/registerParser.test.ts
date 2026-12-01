import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizePatentNumber } from "../../patentNumber";
import { buildPatentResult } from "../../services/buildResult";
import { parseRegisterXml, RegisterParseError } from "../registerParser";

const fx = (f: string) => readFileSync(path.join(__dirname, "../__fixtures__", f), "utf8");
const NOW = new Date("2026-11-30T12:00:00Z");

describe("parseRegisterXml (real OPS responses)", () => {
  it("EP2771468: opposition with multiple opponents, appeal, revocation", () => {
    const raw = parseRegisterXml(fx("register-biblio-ep2771468.xml"));
    expect(raw.applicationRef?.docNumber).toBe("13818570");
    expect(raw.grantDate).toBe("2015-02-11"); // B1 publication, not status change date (2018-03-25)
    expect(raw.titles.find((t) => t.lang === "en")?.text).toMatch(/^ENGINEERING OF SYSTEMS/);
    expect(raw.applicants.map((a) => a.name)).toContain("The Broad Institute, Inc.");
    expect(raw.opponents).toHaveLength(9); // newest of 12 history blocks
    expect(raw.opponents[0]).toMatchObject({ name: "Schlich, George William", status: "ADMISSIBLE", filingDate: "2015-10-26" });
    expect(raw.opponents.filter((o) => o.status === "WITHDRAWN")).toHaveLength(2);
    expect(raw.appeals[0]).toMatchObject({
      caseNumber: "T0844/18-3308",
      phase: "opposition",
      filingDate: "2018-03-28",
      statementOfGroundsDate: "2018-08-01",
      decisionDate: "2020-01-16",
      result: "APPEAL OF PROPRIETOR REJECTED",
    });
    expect(raw.revocationDate).toBe("2020-01-16");
    expect(raw.statuses[0]).toMatchObject({ code: "4", text: "Patent revoked" });
  });

  it("events and procedural steps constituents", () => {
    const ev = parseRegisterXml(fx("register-events.xml"));
    expect(ev.constituentsPresent.events).toBe(true);
    expect(ev.events.find((e) => e.code === "0009261")?.text).toBe("No opposition filed within time limit");
    const ps = parseRegisterXml(fx("register-procedural-steps.xml"));
    expect(ps.proceduralSteps.find((s) => s.code === "IGRA")?.dates[0]).toEqual({ type: "DATE_OF_DISPATCH", date: "2019-06-27" });
  });

  it("rejects invalid XML", () => {
    expect(() => parseRegisterXml("<nope")).toThrow(RegisterParseError);
    expect(() => parseRegisterXml("<a/>")).toThrow(RegisterParseError);
  });
});

describe("buildPatentResult on real data", () => {
  it("EP2771468 → finally revoked, OD revocation decision not invented", () => {
    const r = buildPatentResult(parseRegisterXml(fx("register-biblio-ep2771468.xml")), normalizePatentNumber("EP2771468"), {
      query: "EP2771468", dataSource: "epo-ops", constituents: [], now: NOW,
    });
    expect(r.patent.publicationNumber).toBe("EP2771468B1");
    expect(r.patent.oppositionDeadline).toBe("2015-11-11");
    expect(r.status.code).toBe("FINALLY_REVOKED");
    expect(r.appeals[0]).toMatchObject({ caseNumber: "T 844/18", board: "3.3.08", status: "decided", appellantRole: "proprietor" });
    expect(r.oppositions?.decisions[0]).toMatchObject({ date: null, outcome: "unknown" });
    expect(r.dataQuality.warnings.join(" ")).toMatch(/Opposition Division decision/);
    // Only the final revocation is red
    const red = r.timeline.filter((e) => e.tone === "negative");
    expect(red.length).toBeGreaterThan(0);
    expect(red.every((e) => e.date === "2020-01-16")).toBe(true);
    // No duplicate events
    const keys = r.timeline.map((e) => `${e.type}|${e.date}|${e.title}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("EP4303979 → no opposition filed (explicit)", () => {
    const r = buildPatentResult(parseRegisterXml(fx("register-biblio-ep4303979.xml")), normalizePatentNumber("EP4303979"), {
      query: "EP4303979", dataSource: "epo-ops", constituents: [], now: NOW,
    });
    expect(r.status.code).toBe("NO_OPPOSITION_FILED");
    expect(r.status.verified).toBe(true);
    expect(r.oppositions).toBeNull();
    expect(r.appeals).toHaveLength(0);
    expect(r.appealDataAvailable).toBe(true);
  });

  it("EP4306318 (not granted, examination requested) → under examination, no deadline", () => {
    const r = buildPatentResult(parseRegisterXml(fx("register-biblio-ep4306318.xml")), normalizePatentNumber("EP4306318"), {
      query: "EP4306318", dataSource: "epo-ops", constituents: [], now: NOW,
    });
    expect(r.status.code).toBe("UNDER_EXAMINATION");
    expect(r.status.reasoning.join(" ")).toMatch(/Art\. 99/);
    expect(r.patent.grantDate).toBeNull();
    expect(r.dataQuality.missing).not.toContain("Grant Date");
    expect(r.timeline.map((e) => e.title)).toEqual(expect.arrayContaining(["Application Filed", "Application Published"]));
    expect(r.patent.oppositionDeadline).toBeNull();
  });
});
