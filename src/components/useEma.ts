"use client";

import type { EmaData } from "@/lib/ema/medicines";
import { useShared } from "./useShared";

/** EMA centrally authorised medicines (one request per page load). */
export function useEma(enabled: boolean) {
  return useShared<EmaData>(enabled ? "/api/ema" : null);
}
