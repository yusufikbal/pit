/**
 * Drug Search: active ingredient / combination → library records.
 *
 *  - The query is split into ingredients at "+", ",", "&", "/", " ve ", " and ", " with ".
 *  - Names are compared without case, diacritics, salt and dosage-form words
 *    ("amlodipine besylate" = "amlodipine"); small spelling differences are
 *    tolerated ("Lamivudin" = "lamivudine", "Ivermectine" = "ivermectin").
 *  - Groups: exact (same ingredients), combinations that contain all queried
 *    ingredients, and records for single queried ingredients.
 *  - A patent number (EP…, TR…/…, WO…) finds the records that name it.
 *  - Otherwise the text is looked up in titles and notes (product names etc.).
 */
import { fold } from "./parse";
import { canonicalInn } from "../inn";
import type { LibraryPatent, LibraryRecord } from "./model";

const SALTS = new Set(
  (
    "hydrochloride hcl dihydrochloride sodium disodium potassium calcium magnesium besylate besilate mesylate mesilate " +
    "fumarate hemifumarate maleate tartrate bitartrate succinate acetate citrate phosphate sulfate sulphate bromide " +
    "monohydrate dihydrate trihydrate sesquihydrate hemihydrate pentahydrate hydrate anhydrous " +
    "furoate propionate dipropionate valerate butyrate xinafoate trifenatate tosylate dimesylate camsylate esylate " +
    "malate lactate gluconate oxalate nitrate pamoate embonate hyclate chloride iodide hydrobromide " +
    "gel injection tablet tablets cream spray oral solution"
  ).split(" "),
);

export function normalizeIngredient(s: string): string {
  return fold(canonicalInn(s))
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(" ")
    .filter((w) => w && !SALTS.has(w))
    .join(" ")
    .trim();
}

function lev(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** Same active ingredient, tolerating salts, forms and small spelling differences. */
export function sameIngredient(a: string, b: string): boolean {
  const x = normalizeIngredient(a);
  const y = normalizeIngredient(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  // Ending variants: "lamivudin" / "lamivudine", "ivermectine" / "ivermectin".
  if (s.length >= 5 && l.startsWith(s) && l.length - s.length <= 2) return true;
  // One typo, but only with the same first six letters: drugs of one class share their
  // endings ("empagliflozin" / "dapagliflozin", "losartan" / "valsartan") and must not match.
  return s.length >= 8 && x.slice(0, 6) === y.slice(0, 6) && lev(x, y, 1) <= 1;
}

export function splitQuery(q: string): string[] {
  return q
    .split(/\s*(?:\+|,|&|\/|\bve\b|\band\b|\bwith\b|\bile\b)\s*/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
}

const PATENT_QUERY = /^(EP|TR|WO)\s?\d/i;
const compact = (s: string) => s.replace(/[\s/]+/g, "").toUpperCase();

export type MatchKind = "exact" | "combination" | "component" | "patent" | "text";

export interface SearchHit {
  record: LibraryRecord;
  kind: MatchKind;
  /** Queried ingredients found in this record. */
  matched: string[];
  /** For patent searches: the patents that matched. */
  patents?: LibraryPatent[];
}

function names(r: LibraryRecord): string[] {
  return [...r.ingredients, ...r.aliases];
}

export function searchLibrary(records: LibraryRecord[], query: string): SearchHit[] {
  const q = query.trim();
  if (!q) return [];

  if (PATENT_QUERY.test(q)) {
    const want = compact(q).replace(/([AB]\d|T\d)$/, "");
    const hits: SearchHit[] = [];
    for (const r of records) {
      const ps = r.patents.filter((p) => [p.ep, p.tr, p.wo].some((n) => n && compact(n).startsWith(want)));
      if (ps.length) hits.push({ record: r, kind: "patent", matched: [], patents: ps });
    }
    return hits;
  }

  const parts = splitQuery(q);
  const hits: SearchHit[] = [];
  if (parts.length) {
    for (const r of records) {
      const recNames = names(r);
      const matched = parts.filter((p) => recNames.some((n) => sameIngredient(p, n)));
      if (!matched.length) continue;
      const all = matched.length === parts.length;
      const recCount = r.ingredients.length || 1;
      let kind: MatchKind;
      if (all && recCount === parts.length) kind = "exact";
      else if (all) kind = "combination";
      else if (parts.length > 1 && recCount === 1) kind = "component";
      else continue; // a combination sharing only some ingredients is not shown
      hits.push({ record: r, kind, matched });
    }
  }
  if (hits.length) {
    const order: Record<MatchKind, number> = { exact: 0, combination: 1, component: 2, patent: 3, text: 4 };
    return hits.sort(
      (a, b) =>
        order[a.kind] - order[b.kind] ||
        a.record.ingredients.length - b.record.ingredients.length ||
        a.record.title.localeCompare(b.record.title),
    );
  }

  // Fallback: product names or words in titles / notes.
  const f = fold(q);
  if (f.length < 3) return [];
  return records
    .filter((r) => fold(r.title).includes(f) || fold(r.notes).includes(f))
    .map((record) => ({ record, kind: "text" as const, matched: [] }));
}

/** Titles for suggestions while typing. */
export function suggest(records: LibraryRecord[], query: string, limit = 8): string[] {
  const f = fold(query);
  if (f.length < 2) return [];
  const title: string[] = [];
  const ingredient: string[] = [];
  const contains: string[] = [];
  for (const r of records) {
    const t = fold(r.title);
    if (t.startsWith(f)) title.push(r.title);
    else if (r.ingredients.some((i) => fold(i).startsWith(f))) ingredient.push(r.title);
    else if (t.includes(f)) contains.push(r.title);
  }
  return [...new Set([...title.sort(), ...ingredient.sort(), ...contains.sort()])].slice(0, limit);
}
