import { describe, expect, it } from "vitest";
import { getMockScenarios } from "../../mock/scenarios";
import { normalizePatentNumber } from "../../patentNumber";
import { buildPatentResult } from "../../services/buildResult";
import { buildExportSvg, effectiveScale, exportFileName } from "../exportPng";
import { computeLayout, LAYOUT, measureText } from "../layout";

const NOW = new Date("2026-11-30T12:00:00Z");
const result = (n: string) =>
  buildPatentResult(getMockScenarios(NOW)[n].raw, normalizePatentNumber(n), { query: n, dataSource: "mock", constituents: [], now: NOW });

describe("timeline layout", () => {
  it("runs left→right in chronological order and labels never overlap", () => {
    const r = result("EP9000004");
    const layout = computeLayout(r.timeline);
    const xs = layout.items.map((i) => i.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    for (const side of ["above", "below"] as const) {
      const items = layout.items.filter((i) => i.side === side);
      for (let i = 1; i < items.length; i++) {
        expect(items[i].x - LAYOUT.labelWidth / 2).toBeGreaterThan(items[i - 1].x + LAYOUT.labelWidth / 2);
      }
    }
    // wrapped lines fit inside the label width; nothing is inside the canvas edge
    for (const it of layout.items) {
      for (const line of it.titleLines) expect(measureText(line, LAYOUT.titleSize, 600)).toBeLessThanOrEqual(LAYOUT.labelWidth);
      expect(it.labelY).toBeGreaterThanOrEqual(0);
      expect(it.labelY + it.labelHeight).toBeLessThanOrEqual(layout.height);
      expect(it.x - LAYOUT.labelWidth / 2).toBeGreaterThanOrEqual(0);
      expect(it.x + LAYOUT.labelWidth / 2).toBeLessThanOrEqual(layout.width);
    }
  });
});

describe("PNG export SVG", () => {
  it("contains report information and the full timeline, no UI elements", () => {
    const r = result("EP9000004");
    const { svg, width, height } = buildExportSvg(r, r.timeline, { background: "white", mode: "all" });
    expect(svg).toContain("EP9000004B1");
    expect(svg).toContain("Wireless charging coil arrangement");
    expect(svg).toContain("Example Proprietor GmbH");
    expect(svg).toContain("Patent Finally Revoked");
    expect(svg).toContain("European Patent Register");
    expect(svg).toContain("Data retrieved: 30.11.2026");
    expect(svg).toContain("Opposition");
    expect(svg).toContain("Appeal");
    expect(svg).toContain("MOCK DATA");
    for (const e of r.timeline) expect(svg).toContain(e.date.split("-").reverse().join("."));
    expect(svg).not.toMatch(/<input|<button|Download PNG|Enter an EP/);
    expect(width).toBeGreaterThanOrEqual(computeLayout(r.timeline).width);
    expect(height).toBeGreaterThan(300);
  });

  it("grows with the number of events", () => {
    const r = result("EP9000004");
    const few = buildExportSvg(r, r.timeline.slice(0, 3), { background: "white", mode: "key" });
    const many = buildExportSvg(r, [...r.timeline, ...r.timeline.map((e) => ({ ...e, id: e.id + "x" }))], { background: "white", mode: "all" });
    expect(many.width).toBeGreaterThan(few.width);
  });

  it("transparent background omits the white page rect", () => {
    const r = result("EP9000001");
    expect(buildExportSvg(r, r.timeline, { background: "white", mode: "key" }).svg).toMatch(/<rect width="\d+" height="\d+" fill="#FFFFFF"\/>/);
    expect(buildExportSvg(r, r.timeline, { background: "transparent", mode: "key" }).svg).not.toMatch(/<rect width="\d+" height="\d+" fill="#FFFFFF"\/>/);
  });

  it("escapes source text", () => {
    const r = result("EP9000001");
    r.patent.title = 'A <script>alert("x")</script> & co';
    const { svg } = buildExportSvg(r, r.timeline, { background: "white", mode: "key" });
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");
  });

  it("file name format", () => {
    expect(exportFileName(result("EP9000004"), new Date(2026, 10, 30))).toBe("PIT_EP9000004B1_Timeline_2026-11-30.png");
  });

  it("reduces scale for very large images", () => {
    expect(effectiveScale(1200, 800, 4)).toBe(4);
    expect(effectiveScale(9000, 900, 4)).toBe(1);
  });
});
