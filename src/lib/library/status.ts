import type { LibraryPatent, LibraryRecord, ProtectionValue, Region } from "./model";

export type ProtectionState = "active" | "ended" | "expired" | "invalid" | "na" | "empty" | "other";

/** A library date counts as ended once it is in the past. */
export function protectionState(v: ProtectionValue, today: string): ProtectionState {
  if (v.kind === "date" && v.date) return v.date >= today ? "active" : "ended";
  return v.kind === "date" ? "other" : v.kind;
}

export interface RegionSummary {
  /** Latest date still running among the molecule patent and data protection. */
  until: string | null;
  /** Which protection(s) run until that date. */
  by: ("Molecule patent" | "Data protection")[];
  /** True when neither is running (expired, ended, invalid or not applicable). */
  none: boolean;
}

export function regionSummary(r: LibraryRecord, region: Region, today: string): RegionSummary {
  const v = region === "TR" ? r.tr : r.eu;
  const items = [
    ["Molecule patent", v.molecule],
    ["Data protection", v.dataProtection],
  ] as const;
  const active = items.filter(([, p]) => protectionState(p, today) === "active");
  if (!active.length) {
    const known = items.every(([, p]) => ["expired", "ended", "invalid", "na"].includes(protectionState(p, today)));
    return { until: null, by: [], none: known };
  }
  const until = active.map(([, p]) => p.date as string).sort().at(-1)!;
  return { until, by: active.filter(([, p]) => p.date === until).map(([k]) => k), none: false };
}

export type PatentRegionState = "running" | "ended" | "not-valid" | "status-flag" | "unknown";

/** Whether a patent from the notes is relevant for TR, with its end year. */
export function patentTrLabel(p: LibraryPatent): string {
  switch (p.tr_validity) {
    case "validated":
      return "Valid in TR";
    case "possibly":
      return "May be validated in TR";
    case "invalid":
      return "Not valid in TR";
    case "expired":
      return "Expired in TR";
    default:
      return "TR status not stated";
  }
}

export function patentEnd(p: LibraryPatent, region: Region | "ALL"): string | null {
  if (region === "TR" && p.expiry.tr) return p.expiry.tr;
  if (region === "EU" && p.expiry.eu) return p.expiry.eu;
  if (p.expiry.date) return p.expiry.date;
  return p.expiry.year ? String(p.expiry.year) : null;
}
