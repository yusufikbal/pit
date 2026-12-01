/**
 * OPS fair-use quota as reported by the EPO in the response headers of every
 * OPS call. Two header styles are seen in the wild and both are read:
 *   X-RegisteredQuotaPerWeek-Used: <bytes>        X-IndividualQuotaPerHour-Used: <bytes>
 *   X-RegisteredQuota: used=<bytes>,quota=<bytes> X-IndividualQuota: used=…,quota=…
 * The values are account-wide (per consumer key), so any server instance sees
 * the same totals.
 */
export interface QuotaObservation {
  weekUsedBytes: number | null;
  weekQuotaBytes: number | null;
  hourUsedBytes: number | null;
  hourQuotaBytes: number | null;
  observedAt: number; // epoch ms
}

let last: QuotaObservation | null = null;

function num(v: string | null | undefined): number | null {
  if (!v) return null;
  const n = Number(v.trim());
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function pair(v: string | null): { used: number | null; quota: number | null } {
  const out = { used: null as number | null, quota: null as number | null };
  for (const part of (v ?? "").split(",")) {
    const [k, val] = part.split("=").map((x) => x?.trim());
    if (k === "used") out.used = num(val);
    if (k === "quota") out.quota = num(val);
  }
  return out;
}

type HeaderSource = { get(name: string): string | null };

export function parseQuotaHeaders(h: HeaderSource, now = Date.now()): QuotaObservation | null {
  const reg = pair(h.get("x-registeredquota"));
  const ind = pair(h.get("x-individualquota"));
  const obs: QuotaObservation = {
    weekUsedBytes: num(h.get("x-registeredquotaperweek-used")) ?? reg.used,
    weekQuotaBytes: reg.quota,
    hourUsedBytes: num(h.get("x-individualquotaperhour-used")) ?? ind.used,
    hourQuotaBytes: ind.quota,
    observedAt: now,
  };
  return obs.weekUsedBytes === null && obs.hourUsedBytes === null ? null : obs;
}

export function observeQuotaHeaders(h: HeaderSource) {
  const obs = parseQuotaHeaders(h);
  if (obs) last = obs;
}

export function lastQuotaObservation(): QuotaObservation | null {
  return last;
}

/** Test helper. */
export function resetQuotaObservation() {
  last = null;
}
