/**
 * Finding the molecule patent's number when the library gives only its date.
 *
 * Candidates come from official listings that mark the substance patent: the FDA Orange Book
 * (drug substance flag) and the Health Canada Patent Register ("medicinal ingredient"). Each
 * candidate's European family member (EP) is checked against the library's molecule-patent dates:
 * an EP patent's term is its filing date + 20 years; the TR date is that term, the EU date is that
 * term or later (SPC, at most 5 years).
 */
import { addMonths } from "../dates";
import type { LibraryRecord } from "./model";

export interface EpCandidate {
  ep: string;
  /** EP filing date (from the family data). */
  filingDate: string | null;
  /** Where the candidate came from, e.g. "Orange Book substance patent US 9242986". */
  via: string;
}

export type Verification = "VERIFIED" | "SUPPORTED_CANDIDATE" | "UNVERIFIED" | "CONFLICTING" | "MANUAL_REVIEW_REQUIRED";

export interface MoleculeFind {
  ep: string | null;
  via: string | null;
  /**
   * library: named in the library; high: claims the compound and the dates confirm it; medium:
   * claims the compound, dates do not confirm it; low / none: no patent claiming the compound.
   */
  confidence: "library" | "high" | "medium" | "low" | "none";
  /** Evidence level: VERIFIED = compound claim + dates fit (or the library's own statement). */
  verification?: Verification;
  /** Look-ups that failed: the search is incomplete (never read as "no patent"). */
  incomplete?: string[];
  /** How the dates compare, in a few words. */
  check: string;
  termEnd: string | null;
  candidates: (EpCandidate & { score: number; check: string; termEnd: string | null; type?: string })[];
}

const DAY = 86_400_000;
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;
const libDate = (v: LibraryRecord["tr"]["molecule"]) => (v.kind === "date" && v.date ? v.date : null);

export function scoreCandidate(c: EpCandidate, r: LibraryRecord): { score: number; check: string; termEnd: string | null } {
  const termEnd = c.filingDate ? addMonths(c.filingDate, 240) : null;
  const tr = libDate(r.tr.molecule);
  const eu = libDate(r.eu.molecule);
  const checks: string[] = [];
  let score = 0;
  if (termEnd && tr) {
    if (days(termEnd, tr) <= 45) {
      score += 3;
      checks.push("term = library TR date");
    } else if (termEnd.slice(0, 4) === tr.slice(0, 4)) {
      score += 1;
      checks.push("same year as library TR date");
    }
  }
  if (termEnd && eu) {
    if (days(termEnd, eu) <= 45) {
      score += 3;
      checks.push("term = library EU date");
    } else if (Date.parse(eu) > Date.parse(termEnd) && Date.parse(eu) <= Date.parse(addMonths(termEnd, 60)) + 45 * DAY) {
      score += 2;
      checks.push("library EU date within the SPC period after the term");
    } else if (termEnd.slice(0, 4) === eu.slice(0, 4)) {
      score += 1;
      checks.push("same year as library EU date");
    }
  }
  if (r.patents.some((p) => p.ep && p.ep.replace(/[A-Z]\d?$/, "") === c.ep.replace(/[A-Z]\d?$/, ""))) {
    score += 1;
    checks.push("listed in the library");
  }
  return { score, check: checks.join(" · ") || "dates do not match", termEnd };
}

/** Candidates ranked by how well their term fits the library's dates; `minScore` 0 ranks without requiring a fit. */
export function pickMolecule(r: LibraryRecord, candidates: EpCandidate[], minScore = 1): MoleculeFind {
  const scored = candidates.map((c) => ({ ...c, ...scoreCandidate(c, r) })).sort((a, b) => b.score - a.score);
  const best = scored[0];
  if (!best || best.score < minScore) {
    return { ep: null, via: null, confidence: "none", check: candidates.length ? "No candidate matches the library's dates" : "No candidate found", termEnd: null, candidates: scored };
  }
  return {
    ep: best.ep,
    via: best.via,
    confidence: best.score >= 3 ? "high" : best.score === 2 ? "medium" : "low",
    check: best.check,
    termEnd: best.termEnd,
    candidates: scored,
  };
}
