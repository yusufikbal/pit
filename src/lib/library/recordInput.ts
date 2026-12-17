/**
 * A library record sent back by the browser (a file checked without publishing it). The record
 * was built by PIT's own parser on the server; here its shape is checked and its size bounded
 * before it is used for look-ups.
 */
import type { LibraryIssue, RecordCheck } from "./check";
import type { LibraryPatent, LibraryRecord, ProtectionValue } from "./model";

const str = (v: unknown, max: number): string | null => (typeof v === "string" ? v.slice(0, max) : v === null || v === undefined ? null : null);
const strs = (v: unknown, n: number, max: number): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, n).map((x) => x.slice(0, max)) : []);
const ISO = /^\d{4}(-\d{2}-\d{2})?$/;
const KINDS = new Set(["date", "expired", "invalid", "na", "empty", "other"]);
const VALIDITY = new Set(["validated", "possibly", "invalid", "expired", "unknown"]);
const FLAGS = new Set(["revoked", "revoked-appeal", "withdrawn", "expired", "invalid"]);

function value(v: unknown): ProtectionValue {
  const o = (v ?? {}) as Record<string, unknown>;
  const kind = typeof o.kind === "string" && KINDS.has(o.kind) ? (o.kind as ProtectionValue["kind"]) : "empty";
  const date = typeof o.date === "string" && ISO.test(o.date) ? o.date : null;
  return { kind, date, note: str(o.note, 300), marked: o.marked === true, raw: str(o.raw, 300) ?? "" };
}

function patent(v: unknown): LibraryPatent | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const ep = str(o.ep, 20);
  if (ep !== null && !/^EP\d{6,8}[A-Z]?\d?$/.test(ep)) return null;
  const e = (o.expiry ?? {}) as Record<string, unknown>;
  return {
    ep,
    tr: str(o.tr, 40),
    wo: str(o.wo, 40),
    tr_validity: typeof o.tr_validity === "string" && VALIDITY.has(o.tr_validity) ? (o.tr_validity as LibraryPatent["tr_validity"]) : "unknown",
    expiry: {
      text: str(e.text, 60),
      year: typeof e.year === "number" && e.year > 1900 && e.year < 2200 ? e.year : null,
      date: typeof e.date === "string" && ISO.test(e.date) ? e.date : null,
      tr: str(e.tr, 60),
      eu: str(e.eu, 60),
      spc: e.spc === true,
    },
    flag: typeof o.flag === "string" && FLAGS.has(o.flag) ? (o.flag as LibraryPatent["flag"]) : null,
    subject: str(o.subject, 200),
    line: str(o.line, 600) ?? "",
  };
}

export function recordFromInput(v: unknown): LibraryRecord | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const title = str(o.title, 200);
  const ingredients = strs(o.ingredients, 10, 120);
  if (!title || !ingredients.length) return null;
  const tr = (o.tr ?? {}) as Record<string, unknown>;
  const eu = (o.eu ?? {}) as Record<string, unknown>;
  return {
    id: str(o.id, 40) ?? "file",
    title,
    ingredients,
    aliases: strs(o.aliases, 10, 120),
    tr: { molecule: value(tr.molecule), dataProtection: value(tr.dataProtection) },
    eu: { molecule: value(eu.molecule), dataProtection: value(eu.dataProtection) },
    earliestLaunch: value(o.earliestLaunch),
    patents: (Array.isArray(o.patents) ? o.patents.slice(0, 80) : []).map(patent).filter((p): p is LibraryPatent => !!p),
    remarks: strs(o.remarks, 40, 600),
    notes: str(o.notes, 8000) ?? "",
    reportTypes: strs(o.reportTypes, 10, 60),
    reportDate: typeof o.reportDate === "string" && ISO.test(o.reportDate) ? o.reportDate : null,
    row: typeof o.row === "number" && o.row > 0 && o.row < 100000 ? Math.floor(o.row) : 0,
  };
}

/** Check results of a file sent back by the browser to be e-mailed: shape checked, sizes bounded. */
export function checksFromInput(v: unknown): RecordCheck[] | null {
  if (!Array.isArray(v) || v.length > 3000) return null;
  const out: RecordCheck[] = [];
  for (const x of v) {
    const o = (x ?? {}) as Record<string, unknown>;
    const title = str(o.title, 200);
    if (!title) return null;
    const issues = (Array.isArray(o.issues) ? o.issues.slice(0, 60) : []).map((i) => {
      const q = (i ?? {}) as Record<string, unknown>;
      return {
        severity: q.severity === "error" ? "error" : "warning",
        region: q.region === "TR" || q.region === "EU" ? q.region : null,
        field: str(q.field, 200) ?? "",
        library: str(q.library, 400) ?? "",
        official: str(q.official, 600) ?? "",
        message: str(q.message, 800) ?? "",
        source: str(q.source, 300) ?? "",
      } as LibraryIssue;
    });
    out.push({
      id: str(o.id, 40) ?? "file",
      title,
      row: typeof o.row === "number" && o.row > 0 && o.row < 100000 ? Math.floor(o.row) : 0,
      issues,
      unchecked: strs(o.unchecked, 30, 300),
      at: typeof o.at === "string" && /^\d{4}-\d{2}-\d{2}T/.test(o.at) ? o.at.slice(0, 30) : new Date().toISOString(),
    });
  }
  return out;
}
