/** Drug patent library: one record per active ingredient / combination (from the uploaded Excel). */

export type Region = "TR" | "EU";

/** A protection date cell: a date, or one of the library's status words. */
export interface ProtectionValue {
  kind: "date" | "expired" | "invalid" | "na" | "empty" | "other";
  /** ISO date when kind = "date". */
  date: string | null;
  /** Qualifier written next to the value, e.g. "SPC", "Comb", "orphan". */
  note: string | null;
  /** The cell had an asterisk (footnote mark in the library). */
  marked: boolean;
  /** Original cell text. */
  raw: string;
}

/** TR validity of a patent, as written in the library notes. */
export type TrValidity = "validated" | "possibly" | "invalid" | "expired" | "unknown";

export interface LibraryPatent {
  /** e.g. "EP3127542B1" (normalised, no spaces) */
  ep: string | null;
  /** e.g. "TR2018/16757T4" */
  tr: string | null;
  /** e.g. "WO2025105199A1" */
  wo: string | null;
  tr_validity: TrValidity;
  /** Expiry as written: year or date, with SPC / per-region values. */
  expiry: { text: string | null; year: number | null; date: string | null; tr: string | null; eu: string | null; spc: boolean };
  /** Revoked (final or under appeal) / Withdrawn / Expired / Geçersiz as written. */
  flag: "revoked" | "revoked-appeal" | "withdrawn" | "expired" | "invalid" | null;
  /** What the patent covers (text after the colon). */
  subject: string | null;
  /** The note line it was read from (several lines joined by a new line when the patent is named more than once). */
  line: string;
  /** Every note line naming this patent, as written (kept when duplicate mentions are merged). */
  lines?: string[];
}

export interface LibraryRecord {
  id: string;
  title: string;
  /** Active ingredients (title split at "+" / "&"), without parenthesised aliases. */
  ingredients: string[];
  /** Names in parentheses in the title, e.g. "Epinephrine", "EOHILIA". */
  aliases: string[];
  tr: { molecule: ProtectionValue; dataProtection: ProtectionValue };
  eu: { molecule: ProtectionValue; dataProtection: ProtectionValue };
  earliestLaunch: ProtectionValue;
  patents: LibraryPatent[];
  /** Note lines that do not name a patent. */
  remarks: string[];
  /** Original "Açıklama" text. */
  notes: string;
  reportTypes: string[];
  reportDate: string | null;
  /** Row number in the uploaded sheet (1 = header). */
  row: number;
}

export interface LibraryMeta {
  version: number;
  updatedAt: string;
  updatedBy: string;
  fileName: string;
  sheetName: string;
  records: number;
  patents: number;
}

export interface Library {
  meta: LibraryMeta;
  records: LibraryRecord[];
}
