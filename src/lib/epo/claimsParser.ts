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
import type { Claim, ClaimImage, ClaimSet } from "../types";

/** Ordered node as produced by fast-xml-parser with preserveOrder: { tag: children[], ":@": attrs } or { "#text": … }. */
type ONode = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  processEntities: true,
  preserveOrder: true, // keeps text and inline images (<img>) in reading order
});

export class ClaimsParseError extends Error {}

function tagOf(n: ONode): string | null {
  return Object.keys(n).find((k) => k !== ":@") ?? null;
}

function kids(n: ONode | null | undefined): ONode[] {
  if (!n) return [];
  const t = tagOf(n);
  const v = t ? n[t] : null;
  return Array.isArray(v) ? (v as ONode[]) : [];
}

function attrsOf(n: ONode): Record<string, string> {
  const a = (n[":@"] ?? {}) as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(a)) out[k.replace(/^@_/, "")] = String(v);
  return out;
}

function find(nodes: ONode[], name: string): ONode | null {
  return nodes.find((n) => tagOf(n) === name) ?? null;
}

function findAll(nodes: ONode[], name: string): ONode[] {
  return nodes.filter((n) => tagOf(n) === name);
}

/** Inline image of a claim (chemical formula, mathematical expression, table) as listed in the full text. */
function imageFrom(attrs: Record<string, string>): ClaimImage {
  return {
    id: attrs.id ?? null,
    file: attrs.file ?? attrs.href ?? attrs.src ?? null,
    content: attrs["img-content"] ?? null,
    width: attrs.wi ?? null,
    height: attrs.he ?? null,
  };
}

const IMG_TAG_TEXT = /<img\b([^>]*?)\/?>/gi;
const ATTR_TEXT = /([\w:-]+)\s*=\s*"([^"]*)"/g;

/**
 * Text of a node in reading order. Inline <img> elements (and <img …> markup
 * delivered as escaped text) become markers [[IMG:n]] pointing into `images`.
 */
function textWithImages(nodes: ONode[], images: ClaimImage[]): string {
  let out = "";
  for (const n of nodes) {
    if ("#text" in n) {
      out += String(n["#text"]).replace(IMG_TAG_TEXT, (_m, attrText: string) => {
        const attrs: Record<string, string> = {};
        for (const a of attrText.matchAll(ATTR_TEXT)) attrs[a[1]] = a[2];
        images.push(imageFrom(attrs));
        return `[[IMG:${images.length - 1}]]`;
      });
      continue;
    }
    const tag = tagOf(n);
    if (tag === "img") {
      images.push(imageFrom(attrsOf(n)));
      out += `[[IMG:${images.length - 1}]]`;
    } else if (tag === "br") {
      out += "\n";
    } else if (tag === "claim-text" || tag === "p") {
      out += `\n${textWithImages(kids(n), images)}\n`;
    } else {
      out += textWithImages(kids(n), images);
    }
  }
  return out;
}

function tidy(s: string): string {
  return s
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t\u00a0]+/g, " ")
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

export interface ParsedClaims {
  country: string | null;
  docNumber: string | null;
  kind: string | null;
  /** All languages delivered, English first. */
  sets: ClaimSet[];
}

const LANG_ORDER = ["EN", "DE", "FR"];

export function parseClaimsXml(xml: string): ParsedClaims {
  let doc: ONode[];
  try {
    doc = parser.parse(xml) as ONode[];
  } catch (e) {
    throw new ClaimsParseError(`Invalid XML: ${(e as Error).message}`);
  }
  const root = find(doc, "world-patent-data");
  if (!root) throw new ClaimsParseError("Missing world-patent-data element");
  const ftDoc = find(kids(find(kids(root), "fulltext-documents")), "fulltext-document");
  if (!ftDoc) throw new ClaimsParseError("Missing fulltext-document element");

  const docId = find(kids(find(kids(find(kids(ftDoc), "bibliographic-data")), "publication-reference")), "document-id");
  const val = (name: string) => tidy(textWithImages(kids(find(kids(docId), name)), [])) || null;

  const byLang = new Map<string, ClaimSet>();
  for (const c of findAll(kids(ftDoc), "claims")) {
    const lang = (attrsOf(c).lang ?? "").trim().toUpperCase() || "—";
    const set = byLang.get(lang) ?? { lang, claims: [], images: [] };
    const texts = findAll(kids(c), "claim").flatMap((cl) =>
      findAll(kids(cl), "claim-text").map((ct) => textWithImages(kids(ct), set.images)),
    );
    const claims = toClaims(splitClaims(texts));
    if (!claims.length) continue;
    set.claims.push(...claims);
    byLang.set(lang, set);
  }
  const rank = (l: string) => (LANG_ORDER.includes(l) ? LANG_ORDER.indexOf(l) : LANG_ORDER.length);
  const sets = [...byLang.values()].sort((a, b) => rank(a.lang) - rank(b.lang));

  return { country: val("country"), docNumber: val("doc-number"), kind: val("kind"), sets };
}

/** PIT shows the English claims; without an English text, the language of the publication. */
export function englishOrFirst(sets: ClaimSet[]): ClaimSet | null {
  return sets.find((s) => s.lang === "EN") ?? sets[0] ?? null;
}
