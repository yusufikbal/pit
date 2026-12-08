"use client";

import { useEffect, useState } from "react";
import type { EmaData } from "@/lib/ema/medicines";

let shared: Promise<EmaData> | null = null;

/** EMA centrally authorised medicines (one request per page load). */
export function useEma(enabled: boolean): { data: EmaData | null; error: string | null } {
  const [state, setState] = useState<{ data: EmaData | null; error: string | null }>({ data: null, error: null });
  useEffect(() => {
    if (!enabled) return;
    if (!shared) {
      shared = fetch("/api/ema").then(async (r) => {
        const body = (await r.json()) as { ok: true; data: EmaData } | { ok: false; error: { message: string } };
        if (!body.ok) throw new Error(body.error.message);
        return body.data;
      });
    }
    let alive = true;
    shared
      .then((data) => alive && setState({ data, error: null }))
      .catch((e: Error) => {
        shared = null;
        if (alive) setState({ data: null, error: e.message });
      });
    return () => {
      alive = false;
    };
  }, [enabled]);
  return state;
}
