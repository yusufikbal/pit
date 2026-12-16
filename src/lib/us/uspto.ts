/**
 * USPTO Open Data Portal — patent file wrapper (application status, continuity, patent term
 * adjustment). Active only when USPTO_API_KEY is set (server-side env, never in the client).
 *
 * Verified on 16.12.2026 without a key: base https://api.uspto.gov/api/v1/patent/applications;
 * the routes /{applicationNumber}, /{applicationNumber}/continuity, /{applicationNumber}/adjustment
 * and /search exist (401 Unauthorized; an unknown route answers 403 "Missing Authentication Token");
 * the key is read from the X-API-KEY header (a wrong key turns 401 into 403 Forbidden).
 * NOT yet verified: the JSON field names below. The parser checks them and reports a schema
 * mismatch instead of guessing when they are absent.
 */
import { addMonths } from "../dates";

export const USPTO_API = "https://api.uspto.gov/api/v1/patent/applications";

export interface UsStatus {
  application: string;
  status: string | null;
  filingDate: string | null;
  patentNumber: string | null;
  grantDate: string | null;
  /** Patent term adjustment, days. */
  ptaDays: number | null;
  /** Earliest US non-provisional (or PCT) application whose benefit is claimed (continuation, divisional, CIP). */
  earliestParent: string | null;
  /** 20 years from the earliest relevant filing + PTA; PTE and terminal disclaimers not included. */
  termEnd: string | null;
  abandoned: boolean;
  expired: boolean;
  /** Fields the answer lacked (schema not as expected). */
  missing: string[];
}

/** DOCDB / EPO application numbers ("US 202016774666") → USPTO 8-digit serial ("16774666"). */
export function usptoSerial(app: string): string | null {
  const d = app.replace(/\D/g, "");
  if (d.length === 8) return d;
  if (d.length === 12 && /^(19|20)\d\d/.test(d)) return d.slice(4);
  return null;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const iso = (v: unknown) => {
  const s = str(v);
  return s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};

/** Parses one file wrapper answer (application data with continuity and PTA when present). */
export function parseUsStatus(application: string, body: unknown): UsStatus {
  const bag = obj(body)?.patentFileWrapperDataBag;
  const fw = Array.isArray(bag) ? obj(bag[0]) : null;
  const meta = obj(fw?.applicationMetaData);
  const missing: string[] = [];
  if (!meta) missing.push("patentFileWrapperDataBag[0].applicationMetaData");
  const status = str(meta?.applicationStatusDescriptionText);
  if (meta && status === null) missing.push("applicationStatusDescriptionText");
  const filingDate = iso(meta?.filingDate);
  if (meta && !filingDate) missing.push("filingDate");
  const pta = obj(fw?.patentTermAdjustmentData);
  const ptaRaw = pta?.adjustmentTotalQuantity;
  const ptaDays = typeof ptaRaw === "number" ? ptaRaw : typeof ptaRaw === "string" && /^\d+$/.test(ptaRaw) ? Number(ptaRaw) : null;
  const parents = Array.isArray(fw?.parentContinuityBag) ? (fw!.parentContinuityBag as unknown[]).map(obj).filter((p): p is Obj => !!p) : [];
  // Benefit claims that start the term: continuation, divisional, CIP, PCT national stage — not provisional.
  const relevant = parents
    .filter((p) => !/PRO/i.test(str(p.claimParentageTypeCode) ?? "") && !/provisional/i.test(str(p.claimParentageTypeCodeDescriptionText) ?? ""))
    .map((p) => ({ app: str(p.parentApplicationNumberText), date: iso(p.parentApplicationFilingDate) }))
    .filter((p): p is { app: string | null; date: string } => !!p.date)
    .sort((a, b) => a.date.localeCompare(b.date));
  const base = relevant[0]?.date && filingDate && relevant[0].date < filingDate ? relevant[0].date : filingDate;
  const termEnd = base ? addDays(addMonths(base, 240), ptaDays ?? 0) : null;
  return {
    application,
    status,
    filingDate,
    patentNumber: str(meta?.patentNumber),
    grantDate: iso(meta?.grantDate),
    ptaDays,
    earliestParent: relevant[0]?.app ?? null,
    termEnd,
    abandoned: /abandon/i.test(status ?? ""),
    expired: /expired|lapse/i.test(status ?? ""),
    missing,
  };
}

function addDays(d: string, n: number) {
  if (!n) return d;
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
