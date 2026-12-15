import { formatDate } from "@/lib/dates";
import type { ProtectionValue } from "@/lib/library/model";

/** A library cell as the Excel gives it, the date in dd.mm.yyyy. */
export function cell(v: ProtectionValue): string {
  if (v.kind === "date" && v.date) return `${formatDate(v.date)}${v.note ? ` (${v.note})` : ""}${v.marked ? " *" : ""}`;
  return v.raw || "—";
}
