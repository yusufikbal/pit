"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { UsageInfo } from "@/lib/services/usageService";

/** Dispatched after every request that reaches EPO OPS, so the meter can refresh. */
export const OPS_ACTIVITY_EVENT = "pit:ops-activity";

function bytes(n: number) {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(0, Math.round(n / 1024))} KB`;
}

function when(iso: string) {
  const d = new Date(iso);
  const p = (x: number) => String(x).padStart(2, "0");
  const day = d.toLocaleDateString("en-GB", { weekday: "short" });
  return `${day} ${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function percentText(p: number) {
  return p >= 99.95 ? "100%" : p > 0 && p < 1 ? "<1%" : `${p >= 10 ? Math.floor(p) : p.toFixed(1)}%`;
}

/** Small footer line: share of the weekly EPO OPS fair-use quota left, and when it renews. */
export function UsageMeter() {
  const [usage, setUsage] = useState<UsageInfo | null>(null);
  const timer = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/usage", { cache: "no-store" });
      const body = (await res.json()) as { ok: boolean; data?: UsageInfo };
      if (body.ok && body.data) setUsage(body.data);
    } catch {
      /* keep the last reading */
    }
  }, []);

  useEffect(() => {
    void load();
    const onActivity = () => {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void load(), 1500);
    };
    window.addEventListener(OPS_ACTIVITY_EVENT, onActivity);
    const interval = window.setInterval(() => void load(), 10 * 60 * 1000);
    return () => {
      window.removeEventListener(OPS_ACTIVITY_EVENT, onActivity);
      window.clearInterval(interval);
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [load]);

  if (!usage) return null;

  if (!usage.available || usage.remainingPercent === null || usage.usedBytes === null) {
    return (
      <p className="mt-5 text-[12px] text-black/40">
        EPO OPS weekly quota: usage not available · renews {when(usage.resetsAt)}
        {usage.resetIsEstimate ? " (est.)" : ""}
      </p>
    );
  }

  const left = usage.remainingPercent;
  const color = left > 50 ? "#1F6B3E" : left > 15 ? "#F07F22" : "#B3261E";
  const title = `Fair-use quota: ${bytes(usage.limitBytes)} per week. Used this week: ${bytes(usage.usedBytes)}. Measured ${
    usage.source === "headers" ? "from the EPO response headers" : "from the EPO usage statistics (updated hourly)"
  } at ${usage.measuredAt ? when(usage.measuredAt) : "—"}. The weekly renewal time is an estimate (Monday 00:00 UTC).`;

  return (
    <div className="mt-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[12px] text-black/50" title={title}>
      <span className="font-medium text-ink/70">EPO OPS weekly quota</span>
      <span
        className="relative h-[6px] w-28 overflow-hidden rounded-full bg-black/[0.08]"
        role="meter"
        aria-label="EPO OPS weekly quota left"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(left)}
      >
        <span className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700" style={{ width: `${left}%`, background: color }} />
      </span>
      <span className="tabular">
        <span className="font-medium" style={{ color }}>
          {percentText(left)} left
        </span>
        <span className="mx-1.5 text-black/20">·</span>
        {bytes(usage.usedBytes)} of {bytes(usage.limitBytes)} used
        <span className="mx-1.5 text-black/20">·</span>
        renews {when(usage.resetsAt)}
        {usage.resetIsEstimate ? " (est.)" : ""}
      </span>
    </div>
  );
}
