/**
 * Patent numbers pasted as free text (notes, Excel cells, e-mails) → EP, WO and PCT numbers to look up.
 * TR numbers are skipped: the EP patent on the same line stands for them.
 */
import { normalizeAnyNumber } from "./patentNumber";

const PATTERN = /\bPCT\s*\/\s*[A-Z]{2}\s*\d{2,4}\s*\/\s*\d{4,6}\b|\b(?:EP|WO|US|CA|BR|MX|AR|CL|CO|PE)\s?\d{4}[\s/]?\d{3,8}(?:\s?[A-Z]\d?)?\b/gi;

export interface ExtractedNumbers {
  numbers: string[];
  skipped: string[];
}

export function extractNumbers(text: string): ExtractedNumbers {
  const numbers: string[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(PATTERN)) {
    try {
      const n = normalizeAnyNumber(m[0]);
      if (seen.has(n.epodoc)) continue;
      seen.add(n.epodoc);
      numbers.push(n.display);
    } catch {
      /* not a number after all */
    }
  }
  const skipped = [...new Set([...text.matchAll(/\bTR\s?\d{4}\s?\/\s?\d{2,6}(?:\s?T\d)?\b/gi)].map((m) => m[0].replace(/\s+/g, "")))];
  return { numbers, skipped };
}
