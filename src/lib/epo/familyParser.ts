/**
 * OPS family service (INPADOC extended family) XML → family members, with
 * INPADOC legal events when the "legal" constituent was requested.
 *
 * Verified against a real OPS v3.2 response (__fixtures__/family-legal-ep2400812.xml):
 *   patent-family[@total-result-count] / family-member[@family-id]*
 *     publication-reference / document-id[@document-id-type="docdb"] (country, doc-number, kind, date)
 *     application-reference / document-id[docdb] (country, doc-number, kind, date)
 *     priority-claim* / document-id[docdb]
 *     legal[@code][@desc][@infl]* / L007EP (gazette date), pre (raw lines)
 */
import { XMLParser } from "fast-xml-parser";
import { parseEpoDate } from "../dates";
import type { ISODate } from "../types";

type Node = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (name) => ["family-member", "document-id", "priority-claim", "legal", "pre"].includes(name),
});

/** Latin American patent authorities (ISO 3166 / WIPO ST.3 codes). */
export const LATIN_AMERICA: Record<string, string> = {
  AR: "Argentina",
  BO: "Bolivia",
  BR: "Brazil",
  CL: "Chile",
  CO: "Colombia",
  CR: "Costa Rica",
  CU: "Cuba",
  DO: "Dominican Republic",
  EC: "Ecuador",
  GT: "Guatemala",
  HN: "Honduras",
  MX: "Mexico",
  NI: "Nicaragua",
  PA: "Panama",
  PE: "Peru",
  PY: "Paraguay",
  SV: "El Salvador",
  UY: "Uruguay",
  VE: "Venezuela",
};

export interface DocRef {
  country: string | null;
  docNumber: string | null;
  kind: string | null;
  date: ISODate | null;
}

export interface LegalEvent {
  code: string;
  /** Office that reported the event (L001EP), e.g. "DE" for a national event on an EP patent. */
  country?: string | null;
  description: string | null;
  /** Gazette date of the event (L007EP). */
  date: ISODate | null;
  /** INPADOC influence on the right: "+" positive, "-" negative, null neutral/not given. */
  influence: string | null;
  /** Raw INPADOC lines, as published. */
  text: string[];
}

export interface FamilyMember {
  familyId: string | null;
  publication: DocRef;
  application: DocRef | null;
  priorities: DocRef[];
  legal: LegalEvent[];
}

export interface PatentFamily {
  totalResultCount: number | null;
  legalRequested: boolean;
  members: FamilyMember[];
}

function arr(v: unknown): Node[] {
  return v === undefined || v === null ? [] : ((Array.isArray(v) ? v : [v]) as Node[]);
}

function text(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === "object") return text((v as Node)["#text"]);
  const s = String(v).trim();
  return s || null;
}

function docdb(ref: unknown): DocRef | null {
  const ids = arr((ref as Node | undefined)?.["document-id"]);
  const d = ids.find((i) => i["@_document-id-type"] === "docdb") ?? ids[0];
  if (!d) return null;
  return {
    country: text(d.country),
    docNumber: text(d["doc-number"]),
    kind: text(d.kind),
    date: parseEpoDate(text(d.date)),
  };
}

export class FamilyParseError extends Error {}

export function parseFamilyXml(xml: string): PatentFamily {
  let doc: Node;
  try {
    doc = parser.parse(xml) as Node;
  } catch (e) {
    throw new FamilyParseError(`Invalid XML: ${(e as Error).message}`);
  }
  const fam = (doc["world-patent-data"] as Node | undefined)?.["patent-family"] as Node | undefined;
  if (!fam) throw new FamilyParseError("Missing patent-family element");
  const total = Number(fam["@_total-result-count"]);
  const members: FamilyMember[] = arr(fam["family-member"]).map((m) => ({
    familyId: (m["@_family-id"] as string | undefined) ?? null,
    publication: docdb(m["publication-reference"]) ?? { country: null, docNumber: null, kind: null, date: null },
    application: docdb(m["application-reference"]),
    priorities: arr(m["priority-claim"]).map(docdb).filter((d): d is DocRef => !!d),
    legal: arr(m.legal).map((l) => ({
      code: String(l["@_code"] ?? "").trim(),
      country: text(l.L001EP),
      description: (l["@_desc"] as string | undefined)?.trim() || null,
      date: parseEpoDate(text(l.L007EP)),
      influence: String(l["@_infl"] ?? "").trim() || null,
      text: arr(l.pre).map((p) => text(p) ?? "").filter(Boolean),
    })),
  }));
  return {
    totalResultCount: Number.isFinite(total) ? total : null,
    legalRequested: fam["@_legal"] === "true",
    members,
  };
}

export const isLatin = (m: FamilyMember) => !!m.publication.country && m.publication.country in LATIN_AMERICA;
