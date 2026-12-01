/**
 * OPS published-data full text (claims) XML → claim sets.
 *
 * Verified against a real OPS v3.2 response (__fixtures__/claims-ep2400812-a1.xml):
 *   world-patent-data / fulltext-documents / fulltext-document
 *     bibliographic-data / publication-reference / document-id (country, doc-number, kind)
 *     claims[@lang] / claim / claim-text*   (one claim-text per claim, "1. …")
 *
 * A B publication carries the claims in the three official languages (one
 * <claims> element per language). The numbering is taken from the text as
 * published; claim texts that do not start with the next number are treated
 * as a continuation of the previous claim.
 */
import { XMLParser } from "fast-xml-parser";
import type { Claim, ClaimSet } from "../types";

type Node = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  processEntities: true,
});

export class ClaimsParseError extends Error {}

function arr<T = Node>(v: unknown): T[] {
  if (v === undefined || v === null) return [];
  return (Array.isArray(v) ? v : [v]) as T[];
}

function child(v: unknown, name: string): unknown {
  if (!v || typeof v !== "object") return undefined;
  if (Array.isArray(v)) return child(v[0], name);
  return (v as Node)[name];
}

/** All text of a node, including nested elements (own text first). */
function flatText(v: unknown): string {
  if (v === undefined || v === null) return "";
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (Array.isArray(v)) return v.map(flatText).filter(Boolean).join("\n");
  if (typeof v === "object") {
    const parts: string[] = [];
    for (const [k, val] of Object.entries(v as Node)) {
      if (k.startsWith("@_")) continue;
      const t = flatText(val);
      if (t) parts.push(t);
    }
    return parts.join("\n");
  }
  return "";
}

function tidy(s: string): string {
  return s
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const LEADING_NUMBER = /^\s*(\d{1,3})\s*[.)]\s*/;

/** Splits the claim-text elements of one language into numbered claims. */
export function splitClaims(texts: string[]): { number: number; text: string }[] {
  const out: { number: number; text: string }[] = [];
  for (const raw of texts) {
    const t = tidy(raw);
    if (!t) continue;
    const m = LEADING_NUMBER.exec(t);
    const n = m ? Number(m[1]) : NaN;
    const expected = (out.at(-1)?.number ?? 0) + 1;
    if (m && (n === expected || out.length === 0)) {
      out.push({ number: n, text: t.slice(m[0].length).trim() });
    } else if (out.length) {
      out[out.length - 1].text += `\n${t}`;
    } else {
      out.push({ number: 1, text: t });
    }
  }
  return out;
}

const REF_KEYWORD = String.raw`(?:claims?|patentanspr(?:uch|üche|üchen|uchs)|anspr(?:uch|üche|üchen|uchs)|revendications?)`;
const REF_LIST = String.raw`(?:n[or]s?\.?\s*)?(\d{1,3}(?:\s*(?:,|;|-|–|to|or|and|and\/or|bis|oder|und|à|ou|et)\s*\d{1,3})*)`;
const REF_RE = new RegExp(String.raw`\b${REF_KEYWORD}\s+${REF_LIST}`, "giu");
const RANGE_RE = /(\d{1,3})\s*(?:-|–|to|bis|à)\s*(\d{1,3})/giu;
const ALL_PRECEDING_RE =
  /\b(?:any|one|either|each|all)\b[^.;:]{0,30}\b(?:preceding|previous|foregoing|above)\s+claims?\b|\bvorhergehenden\s+ansprüche|\bvorangehenden\s+ansprüche|\brevendications\s+précédentes/iu;
const PRECEDING_ONE_RE = /\b(?:the\s+)?(?:preceding|previous)\s+claim\b|\bvorhergehenden\s+anspruch\b|\brevendication\s+précédente\b/iu;

/**
 * Claims a claim refers back to, derived from its wording (EN/DE/FR):
 * "claim 1", "claims 1 to 3", "claims 2 or 3", "any one of the preceding claims".
 */
export function claimReferences(text: string, own: number): number[] {
  const refs = new Set<number>();
  for (const m of text.matchAll(REF_RE)) {
    const list = m[1];
    for (const r of list.matchAll(RANGE_RE)) {
      const a = Number(r[1]);
      const b = Number(r[2]);
      if (b >= a && b - a < 200) for (let i = a; i <= b; i++) refs.add(i);
    }
    for (const d of list.matchAll(/\d{1,3}/g)) refs.add(Number(d[0]));
  }
  // "any preceding claim" without explicit numbers = all earlier claims; "any preceding claim 7 to 9" = 7–9.
  if (refs.size === 0) {
    if (ALL_PRECEDING_RE.test(text)) for (let i = 1; i < own; i++) refs.add(i);
    else if (PRECEDING_ONE_RE.test(text) && own > 1) refs.add(own - 1);
  }
  return [...refs].filter((n) => n >= 1 && n !== own && n < own + 50).sort((a, b) => a - b);
}

function toClaims(parts: { number: number; text: string }[]): Claim[] {
  const max = Math.max(0, ...parts.map((p) => p.number));
  return parts.map((p) => {
    const refersTo = claimReferences(p.text, p.number).filter((n) => n <= max);
    return { number: p.number, text: p.text, refersTo, independent: refersTo.length === 0 };
  });
}

const LANG_ORDER = ["EN", "DE", "FR"];

export interface ParsedClaims {
  country: string | null;
  docNumber: string | null;
  kind: string | null;
  sets: ClaimSet[];
}

export function parseClaimsXml(xml: string): ParsedClaims {
  let doc: unknown;
  try {
    doc = parser.parse(xml);
  } catch (e) {
    throw new ClaimsParseError(`Invalid XML: ${(e as Error).message}`);
  }
  const root = child(doc, "world-patent-data");
  if (!root) throw new ClaimsParseError("Missing world-patent-data element");
  const ftDoc = child(child(root, "fulltext-documents"), "fulltext-document");
  if (!ftDoc) throw new ClaimsParseError("Missing fulltext-document element");

  const docId = child(child(child(ftDoc, "bibliographic-data"), "publication-reference"), "document-id");
  const val = (name: string) => flatText(child(docId, name)).trim() || null;

  const byLang = new Map<string, ClaimSet>();
  for (const c of arr<Node>(child(ftDoc, "claims"))) {
    const lang = String(c["@_lang"] ?? "").trim().toUpperCase() || "—";
    const texts = arr(c.claim).flatMap((cl) => arr(child(cl, "claim-text")).map(flatText));
    const claims = toClaims(splitClaims(texts));
    if (!claims.length) continue;
    const existing = byLang.get(lang);
    if (existing) existing.claims.push(...claims);
    else byLang.set(lang, { lang, claims });
  }
  const rank = (l: string) => (LANG_ORDER.includes(l) ? LANG_ORDER.indexOf(l) : LANG_ORDER.length);
  const sets = [...byLang.values()].sort((a, b) => rank(a.lang) - rank(b.lang));

  return { country: val("country"), docNumber: val("doc-number"), kind: val("kind"), sets };
}
