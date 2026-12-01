import { readFileSync } from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import { describe, expect, it, vi } from "vitest";
import { parseQuotaHeaders } from "../quota";
import { tiffToPng } from "../tiffToPng";

vi.mock("server-only", () => ({}));

describe("tiffToPng", () => {
  it("converts a bi-level CCITT G4 page (as delivered by OPS) to a downscaled grayscale PNG", () => {
    const tiff = readFileSync(path.join(__dirname, "../__fixtures__/page-g4.tif"));
    const png = PNG.sync.read(tiffToPng(tiff));
    expect(png.width).toBe(1240); // 2480 px wide → factor 2
    expect(png.height).toBe(300);
    const at = (x: number, y: number) => png.data[(y * png.width + x) * 4];
    expect(at(250, 100)).toBe(0); // inside the black rectangle
    expect(at(10, 10)).toBe(255); // paper
  });

  it("rejects data that is not a TIFF", () => {
    expect(() => tiffToPng(Buffer.from("not a tiff"))).toThrow();
  });
});

describe("OPS quota headers", () => {
  const h = (o: Record<string, string>) => ({ get: (k: string) => o[k.toLowerCase()] ?? null });

  it("reads the per-week / per-hour used headers", () => {
    expect(parseQuotaHeaders(h({ "x-registeredquotaperweek-used": "123456", "x-individualquotaperhour-used": "789" }), 1)).toEqual({
      weekUsedBytes: 123456,
      weekQuotaBytes: null,
      hourUsedBytes: 789,
      hourQuotaBytes: null,
      observedAt: 1,
    });
  });

  it("reads the used=…,quota=… form", () => {
    expect(parseQuotaHeaders(h({ "x-registeredquota": "used=2000,quota=4294967296" }), 1)).toMatchObject({
      weekUsedBytes: 2000,
      weekQuotaBytes: 4294967296,
    });
  });

  it("ignores responses without quota headers", () => {
    expect(parseQuotaHeaders(h({ "x-throttling-control": "idle" }))).toBeNull();
  });
});

describe("usage service", () => {
  it("week window runs Monday 00:00 – next Monday 00:00 UTC", async () => {
    const { weekWindow } = await import("../../services/usageService");
    const w = weekWindow(new Date("2026-12-03T15:00:00Z")); // Thursday
    expect(w.start.toISOString()).toBe("2026-11-30T00:00:00.000Z");
    expect(w.end.toISOString()).toBe("2026-12-07T00:00:00.000Z");
    expect(weekWindow(new Date("2026-12-06T23:59:00Z")).start.toISOString()).toBe("2026-11-30T00:00:00.000Z");
    expect(weekWindow(new Date("2026-12-07T00:00:00Z")).start.toISOString()).toBe("2026-12-07T00:00:00.000Z");
  });

  it("sums total_response_size in both known response shapes", async () => {
    const { sumResponseSize } = await import("../../services/usageService");
    expect(sumResponseSize({ data: [{ timestamp: 1, total_response_size: 1000 }, { timestamp: 2, total_response_size: "500" }] })).toBe(1500);
    expect(
      sumResponseSize({
        environments: [
          {
            name: "prod",
            dimensions: [
              {
                name: "x",
                metrics: [
                  { name: "total_response_size", values: [{ timestamp: 1, value: "2048" }, { timestamp: 2, value: "1024" }] },
                  { name: "message_count", values: [{ timestamp: 1, value: "9" }] },
                ],
              },
            ],
          },
        ],
      }),
    ).toBe(3072);
    expect(sumResponseSize({ foo: 1 })).toBeNull();
  });

  it("reports percent left from the response headers of the latest OPS call", async () => {
    vi.resetModules();
    const quota = await import("../quota");
    const { getUsage } = await import("../../services/usageService");
    const now = new Date("2026-12-03T15:00:00Z");
    vi.useFakeTimers({ now });
    quota.observeQuotaHeaders({ get: (k: string) => (k === "x-registeredquotaperweek-used" ? String(1024 ** 3) : null) });
    const u = await getUsage(now);
    vi.useRealTimers();
    expect(u).toMatchObject({ available: true, source: "headers", usedBytes: 1024 ** 3, limitBytes: 4 * 1024 ** 3, resetsAt: "2026-12-07T00:00:00.000Z" });
    expect(u.remainingPercent).toBeCloseTo(75);
  });
});
