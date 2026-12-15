/**
 * EP publication number normalization.
 *
 * Accepts e.g. "EP3689365B1", "EP3689365", "EP 3689365 B1", "ep-3.689.365 b1",
 * "3689365". Returns canonical parts and representations used by OPS.
 */

export interface NormalizedPatentNumber {
  country: "EP";
  /** 7-digit document number, zero-padded (EP numbers are 7 digits). */
  number: string;
  /** Kind code if given (A1, A2, A3, A4, B1, B2, B3, B8, B9) else null. */
  kind: string | null;
  /** EP3689365B1 or EP3689365 */
  display: string;
  /** OPS epodoc format: EP3689365 (register service ignores kind codes). */
  epodoc: string;
}

const VALID_KINDS = new Set(["A1", "A2", "A3", "A4", "A8", "A9", "B1", "B2", "B3", "B8", "B9"]);

export class InvalidPatentNumberError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidPatentNumberError";
  }
}

export function normalizePatentNumber(input: string): NormalizedPatentNumber {
  if (typeof input !== "string") throw new InvalidPatentNumberError("Patent number is required.");
  const compact = input
    .toUpperCase()
    .normalize("NFKC")
    .replace(/[\s.\-\/_,]/g, "");

  if (!compact) throw new InvalidPatentNumberError("Patent number is required.");

  const m = /^(?:EP)?(\d{1,7})([AB]\d)?$/.exec(compact);
  if (!m) {
    if (/^[A-Z]{2}/.test(compact) && !compact.startsWith("EP")) {
      throw new InvalidPatentNumberError(
        "Only European patent (EP) publication numbers are supported.",
      );
    }
    throw new InvalidPatentNumberError(
      "Enter an EP publication number, e.g. EP3689365B1, EP3689365 or EP 3689365 B1.",
    );
  }

  const digits = m[1];
  if (digits.length < 6) {
    throw new InvalidPatentNumberError("EP publication numbers have 7 digits, e.g. EP3689365.");
  }
  const number = digits.padStart(7, "0");
  const kind = m[2] ?? null;
  if (kind && !VALID_KINDS.has(kind)) {
    throw new InvalidPatentNumberError(`Unknown EP kind code "${kind}".`);
  }

  return {
    country: "EP",
    number,
    kind,
    display: `EP${number}${kind ?? ""}`,
    epodoc: `EP${number}`,
  };
}

/** Formats an EP application number "19154286" as "19154286.4"-less canonical "EP19154286". */
export function formatApplicationNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const clean = raw.toUpperCase().replace(/\s/g, "");
  return clean.startsWith("EP") ? clean : `EP${clean}`;
}

/* ------------------------------------------------------------------ */
/* Any publication number (for family-based modes)                     */
/* ------------------------------------------------------------------ */

export interface PublicationNumber {
  /** "application" for a PCT application number (PCT/EP2014/068913); otherwise a publication number. */
  type?: "publication" | "application";
  /** Country / authority code, e.g. EP, WO, US, CA, BR. */
  country: string;
  /** Document number as OPS (epodoc) writes it, e.g. 2010068253 for WO, 8129385 for US. */
  number: string;
  kind: string | null;
  /** e.g. WO2010068253A1 */
  display: string;
  /** OPS epodoc format, e.g. WO2010068253 */
  epodoc: string;
}

/**
 * EP, WO and national publication numbers: "WO2010068253A1", "WO 2010/068253", "WO03/012345",
 * "US 8,129,385 B2", "CA2926129C", "BR112015018252". EP numbers keep the EP rules.
 */
export function normalizeAnyNumber(input: string): PublicationNumber {
  if (typeof input !== "string" || !input.trim()) throw new InvalidPatentNumberError("Patent number is required.");
  const raw = input.toUpperCase().normalize("NFKC").trim();
  const compact = raw.replace(/[\s.\-_,]/g, "");
  // PCT application: "PCT/EP2014/068913", "PCT/US00/10199", or its EPO form "WO2014EP068913".
  const pct = /^PCT\/?([A-Z]{2})\/?(\d{2}|\d{4})\/?(\d{4,6})$/.exec(compact) ?? /^WO(\d{4})([A-Z]{2})(\d{4,6})$/.exec(compact);
  if (pct) {
    const [cc, yy, serial] = compact.startsWith("PCT") ? [pct[1], pct[2], pct[3]] : [pct[2], pct[1], pct[3]];
    const year = yy.length === 2 ? (Number(yy) > 50 ? `19${yy}` : `20${yy}`) : yy;
    return {
      type: "application",
      country: "WO",
      number: `${cc}${year}${serial}`,
      kind: null,
      display: `PCT/${cc}${year}/${serial}`,
      epodoc: `WO${year}${cc}${serial}`,
    };
  }
  if (/^(EP)?\d/.test(compact) && !/^WO/.test(compact)) {
    const ep = normalizePatentNumber(input);
    return { country: "EP", number: ep.number, kind: ep.kind, display: ep.display, epodoc: ep.epodoc };
  }
  const wo = /^(?:PCT)?WO(\d{2}|\d{4})\/?(\d{1,6})([A-Z]\d?)?$/.exec(compact);
  if (wo) {
    const year = wo[1].length === 2 ? (Number(wo[1]) > 50 ? `19${wo[1]}` : `20${wo[1]}`) : wo[1];
    const serial = wo[2].padStart(6, "0");
    const kind = wo[3] ?? null;
    return { country: "WO", number: `${year}${serial}`, kind, display: `WO${year}${serial}${kind ?? ""}`, epodoc: `WO${year}${serial}` };
  }
  // Brazil, historical INPI numbers: "PI 0607762-5", "PI0607762", "BRPI0607762", "BRPI0607762B1"
  // (PI patent, MU utility model, C1/C2 certificates of addition). The check digit after the dash is
  // not part of the EPO number; the original text is kept as typed in `display`.
  const br = /^(?:BR)?(PI|MU|MI|DI|C\d)(\d{7})(\d)?([AB]\d?)?$/.exec(compact);
  if (br) {
    const number = `${br[1]}${br[2]}`;
    return { country: "BR", number, kind: br[4] ?? null, display: `BR ${br[1]} ${br[2]}${br[3] ? `-${br[3]}` : ""}${br[4] ? ` ${br[4]}` : ""}`, epodoc: `BR${number}` };
  }
  const m = /^([A-Z]{2})\/?(\d{4,13})([A-Z]\d?)?$/.exec(compact.replace(/\//g, ""));
  if (!m || m[1] === "EP") {
    throw new InvalidPatentNumberError("Enter an EP, WO or national publication number, e.g. EP3689365, WO2010068253 or US8129385.");
  }
  const [, country, number, kind = null] = m;
  return { country, number, kind, display: `${country}${number}${kind ?? ""}`, epodoc: `${country}${number}` };
}

/** A patent number rather than an active ingredient: at least five digits and a valid EP / WO / national number. */
export function looksLikePatentNumber(v: string): boolean {
  if (!/\d{5,}/.test(v.replace(/[\s.,/-]/g, ""))) return false;
  try {
    normalizeAnyNumber(v);
    return true;
  } catch {
    return false;
  }
}
