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
