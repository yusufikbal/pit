/**
 * OPS published-data images inquiry XML → page layout of the full document.
 *
 * Verified against a real OPS v3.2 response (__fixtures__/image-inquiry-ep2400812-a1.xml):
 *   document-inquiry / inquiry-result* (one per publication kind)
 *     publication-reference / document-id (country, doc-number, kind)
 *     document-instance[@desc="FullDocument"][@number-of-pages][@link]
 *       document-section[@name][@start-page]*   (BIBLIOGRAPHY, DESCRIPTION, CLAIMS, DRAWINGS …)
 */
import { XMLParser } from "fast-xml-parser";

type Node = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  isArray: (name) => ["inquiry-result", "document-instance", "document-section", "document-format"].includes(name),
});

export interface DocumentPages {
  kind: string | null;
  /** e.g. "published-data/images/EP/2400812/B1/fullimage" */
  link: string;
  totalPages: number;
  sections: { name: string; startPage: number }[];
  /** First and last page of the claims section (all languages), or null. */
  claims: { from: number; to: number } | null;
}

function arr(v: unknown): Node[] {
  return v === undefined || v === null ? [] : ((Array.isArray(v) ? v : [v]) as Node[]);
}

function text(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v === "object") return text((v as Node)["#text"]);
  return String(v).trim() || null;
}

export function parseImageInquiry(xml: string, kind: string): DocumentPages | null {
  const doc = parser.parse(xml) as Node;
  const inquiry = (doc["world-patent-data"] as Node | undefined)?.["document-inquiry"] as Node | undefined;
  const results = arr(inquiry?.["inquiry-result"]);
  const kindOf = (r: Node) =>
    text(((r["publication-reference"] as Node | undefined)?.["document-id"] as Node | undefined)?.kind);
  const result = results.find((r) => kindOf(r) === kind) ?? (results.length === 1 ? results[0] : undefined);
  if (!result) return null;
  const full = arr(result["document-instance"]).find((i) => i["@_desc"] === "FullDocument");
  if (!full) return null;
  const totalPages = Number(full["@_number-of-pages"]);
  const link = String(full["@_link"] ?? "");
  if (!Number.isFinite(totalPages) || totalPages < 1 || !link) return null;

  const sections = arr(full["document-section"])
    .map((s) => ({ name: String(s["@_name"] ?? ""), startPage: Number(s["@_start-page"]) }))
    .filter((s) => s.name && Number.isFinite(s.startPage))
    .sort((a, b) => a.startPage - b.startPage);
  const c = sections.find((s) => s.name === "CLAIMS");
  let claims: DocumentPages["claims"] = null;
  if (c) {
    const next = sections.find((s) => s.startPage > c.startPage);
    claims = { from: c.startPage, to: Math.max(c.startPage, (next?.startPage ?? totalPages + 1) - 1) };
  }
  return { kind: kindOf(result), link, totalPages, sections, claims };
}
