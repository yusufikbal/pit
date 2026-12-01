import "server-only";
import { TtlCache } from "../epo/cache";
import { opsGet } from "../epo/client";
import { getCredentials } from "../epo/config";
import { lastQuotaObservation } from "../epo/quota";

/**
 * Weekly OPS fair-use quota: how much of it is used and when it renews.
 *
 * - Limit: 4 GB per week for non-paying users (EPO OPS fair use), unless the
 *   EPO reports a quota in the response headers. EPO_WEEKLY_QUOTA_GB overrides.
 * - Used: from the quota headers of the latest OPS response (exact, account
 *   wide) when they were seen in the current week; otherwise from the OPS Data
 *   Usage API (does not count against the quota; updated hourly).
 * - Week: assumed to run Monday 00:00 – Sunday 24:00 UTC. The EPO documents
 *   the quota per week; the exact reset moment is not verified, so the reset
 *   time is labelled as an estimate.
 */
export interface UsageInfo {
  available: boolean;
  usedBytes: number | null;
  limitBytes: number;
  usedPercent: number | null;
  remainingPercent: number | null;
  windowStart: string;
  resetsAt: string;
  resetIsEstimate: boolean;
  source: "headers" | "usage-api" | null;
  measuredAt: string | null;
  message?: string;
}

const cache = new TtlCache<{ used: number; at: number }>(5 * 60 * 1000, 4);

export function weekWindow(now = new Date()): { start: Date; end: Date } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dow = (start.getUTCDay() + 6) % 7; // Monday = 0
  start.setUTCDate(start.getUTCDate() - dow);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 7);
  return { start, end };
}

const ddmmyyyy = (d: Date) =>
  `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;

/**
 * Sum of total_response_size in a Data Usage API response. Accepts both the
 * flat form ({data:[{timestamp,total_response_size}]}) and the metrics form
 * ({…metrics:[{name:"total_response_size",values:[{timestamp,value}]}]}).
 */
export function sumResponseSize(json: unknown): number | null {
  let total = 0;
  let found = false;
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    if ("total_response_size" in o) {
      const n = Number(o.total_response_size);
      if (Number.isFinite(n)) {
        total += n;
        found = true;
      }
    }
    if (o.name === "total_response_size" && Array.isArray(o.values)) {
      for (const it of o.values) {
        const n = Number(typeof it === "object" && it ? (it as Record<string, unknown>).value : it);
        if (Number.isFinite(n)) {
          total += n;
          found = true;
        }
      }
      return;
    }
    for (const [k, val] of Object.entries(o)) if (k !== "total_response_size") walk(val);
  };
  walk(json);
  return found ? total : null;
}

const GB = 1024 ** 3;

export async function getUsage(now = new Date()): Promise<UsageInfo> {
  const { start, end } = weekWindow(now);
  const envGb = Number(process.env.EPO_WEEKLY_QUOTA_GB);
  const header = lastQuotaObservation();
  const headerThisWeek = header && header.observedAt >= start.getTime() && header.weekUsedBytes !== null ? header : null;
  const limitBytes = headerThisWeek?.weekQuotaBytes ?? (Number.isFinite(envGb) && envGb > 0 ? envGb : 4) * GB;
  const base = {
    limitBytes,
    windowStart: start.toISOString(),
    resetsAt: end.toISOString(),
    resetIsEstimate: true,
  };
  const result = (used: number, source: UsageInfo["source"], at: number): UsageInfo => {
    const usedPercent = Math.min(100, Math.max(0, (used / limitBytes) * 100));
    return {
      ...base,
      available: true,
      usedBytes: used,
      usedPercent,
      remainingPercent: 100 - usedPercent,
      source,
      measuredAt: new Date(at).toISOString(),
    };
  };
  const unavailable = (message: string): UsageInfo => ({
    ...base,
    available: false,
    usedBytes: null,
    usedPercent: null,
    remainingPercent: null,
    source: null,
    measuredAt: null,
    message,
  });

  if (headerThisWeek && now.getTime() - headerThisWeek.observedAt < 60 * 60 * 1000) {
    return result(headerThisWeek.weekUsedBytes as number, "headers", headerThisWeek.observedAt);
  }
  if (!getCredentials()) return unavailable("EPO OPS is not configured.");

  const key = start.toISOString();
  let hit = cache.get(key);
  if (!hit) {
    try {
      const range = `${ddmmyyyy(start)}~${ddmmyyyy(now)}`;
      const res = await opsGet(`/developers/me/stats/usage?timeRange=${encodeURIComponent(range)}`, "application/json");
      const used = sumResponseSize(JSON.parse(res.body));
      if (used === null) return headerThisWeek ? result(headerThisWeek.weekUsedBytes as number, "headers", headerThisWeek.observedAt) : unavailable("The EPO usage statistics could not be read.");
      hit = { used, at: Date.now() };
      cache.set(key, hit);
    } catch {
      return headerThisWeek
        ? result(headerThisWeek.weekUsedBytes as number, "headers", headerThisWeek.observedAt)
        : unavailable("The EPO usage statistics are not available right now.");
    }
  }
  // The usage API lags up to an hour; a newer header reading wins if larger.
  if (headerThisWeek && (headerThisWeek.weekUsedBytes as number) > hit.used) {
    return result(headerThisWeek.weekUsedBytes as number, "headers", headerThisWeek.observedAt);
  }
  return result(hit.used, "usage-api", hit.at);
}
