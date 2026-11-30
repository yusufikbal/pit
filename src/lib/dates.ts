import type { ISODate } from "./types";

/** Parses EPO dates ("20200805", "2020-08-05") into ISO "2020-08-05". Returns null if invalid. */
export function parseEpoDate(raw: unknown): ISODate | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  let y: number, m: number, d: number;
  let match = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (!match) match = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (match) {
    y = +match[1];
    m = +match[2];
    d = +match[3];
  } else {
    const dm = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s);
    if (!dm) return null;
    d = +dm[1];
    m = +dm[2];
    y = +dm[3];
  }
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return null;
  return `${y.toString().padStart(4, "0")}-${pad(m)}-${pad(d)}`;
}

function pad(n: number) {
  return n.toString().padStart(2, "0");
}

/** DD.MM.YYYY */
export function formatDate(iso: ISODate | null | undefined): string {
  if (!iso) return "Not available";
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return "Not available";
  return `${d}.${m}.${y}`;
}

export function formatDateTime(isoTimestamp: string): string {
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return "Not available";
  return `${pad(dt.getUTCDate())}.${pad(dt.getUTCMonth() + 1)}.${dt.getUTCFullYear()} ${pad(
    dt.getUTCHours(),
  )}:${pad(dt.getUTCMinutes())} UTC`;
}

/**
 * Adds calendar months following Rule 131(4) EPC: if the corresponding day
 * does not exist in the target month, the period ends on the last day of that month.
 */
export function addMonths(iso: ISODate, months: number): ISODate {
  const [y, m, d] = iso.split("-").map(Number);
  const targetMonthIndex = m - 1 + months;
  const ty = y + Math.floor(targetMonthIndex / 12);
  const tm = ((targetMonthIndex % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  const td = Math.min(d, lastDay);
  return `${ty}-${pad(tm + 1)}-${pad(td)}`;
}

export function todayIso(now: Date = new Date()): ISODate {
  return `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
}

export function compareIso(a: ISODate | null, b: ISODate | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}

export function fileDateStamp(now: Date = new Date()): string {
  // Local date for the filename (the user's calendar day).
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
