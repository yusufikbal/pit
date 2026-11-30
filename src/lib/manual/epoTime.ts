/**
 * EPC time-limit arithmetic used by manual mode.
 *
 *  - Rule 131(4) EPC: a period in months ends on the day of the later month with
 *    the same number as the triggering day; if there is no such day, on the
 *    last day of that month (see addMonths).
 *  - Rule 126(2) / 127(2) EPC (as in force since 1 November 2023): a notified
 *    document is deemed delivered on the date it bears. For documents bearing
 *    an earlier date, the former "10-day rule" applied (deemed delivered on the
 *    10th day after handover to the postal service / dispatch).
 *  - Rule 134(1) EPC: a time limit expiring on a day on which the EPO filing
 *    offices are not open is extended to the next working day. PIT applies this
 *    automatically for Saturdays and Sundays. EPO closing days (public holidays,
 *    announced yearly in the Official Journal) are NOT included and must be
 *    checked manually.
 */
import { addMonths } from "../dates";
import type { ISODate } from "../types";

export const NEW_NOTIFICATION_RULE_DATE: ISODate = "2023-11-01";

function toUtc(iso: ISODate): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(d: Date): ISODate {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: ISODate, days: number): ISODate {
  const d = toUtc(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return fromUtc(d);
}

export function daysBetween(from: ISODate, to: ISODate): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);
}

export function weekday(iso: ISODate): number {
  return toUtc(iso).getUTCDay(); // 0 = Sunday
}

export interface NotificationResult {
  date: ISODate;
  basis: string;
}

/**
 * Deemed date of notification of a document, from the date it bears (dispatch
 * date). An actual notification date entered by the user takes precedence.
 */
export function deemedNotification(documentDate: ISODate, override?: ISODate | null): NotificationResult {
  if (override) {
    return { date: override, basis: "Notification date entered manually" };
  }
  if (documentDate >= NEW_NOTIFICATION_RULE_DATE) {
    return {
      date: documentDate,
      basis: "Rule 126(2)/127(2) EPC: deemed delivered on the date the document bears",
    };
  }
  return {
    date: addDays(documentDate, 10),
    basis: "Rule 126(2) EPC (former version, documents dated before 01.11.2023): deemed delivered on the 10th day",
  };
}

export interface RolledDate {
  date: ISODate;
  /** Original expiry before Rule 134(1) extension. */
  rawDate: ISODate;
  extended: boolean;
}

/** Rule 134(1) EPC — weekend extension only (EPO closing days must be checked separately). */
export function rollForwardWeekend(iso: ISODate): RolledDate {
  let d = iso;
  while (weekday(d) === 0 || weekday(d) === 6) d = addDays(d, 1);
  return { date: d, rawDate: iso, extended: d !== iso };
}

export function periodEnd(start: ISODate, months: number): RolledDate {
  return rollForwardWeekend(addMonths(start, months));
}
