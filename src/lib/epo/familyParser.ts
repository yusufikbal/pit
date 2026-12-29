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
  BZ: "Belize",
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

/** Central America (PIT target group): the seven countries of the isthmus. */
export const CENTRAL_AMERICA: Record<string, string> = {
  GT: "Guatemala",
  BZ: "Belize",
  HN: "Honduras",
  SV: "El Salvador",
  NI: "Nicaragua",
  CR: "Costa Rica",
  PA: "Panama",
};

/** Eastern Europe (PIT target group). */
export const EASTERN_EUROPE: Record<string, string> = {
  PL: "Poland",
  CZ: "Czechia",
  SK: "Slovakia",
  HU: "Hungary",
  RO: "Romania",
  BG: "Bulgaria",
  HR: "Croatia",
  SI: "Slovenia",
  EE: "Estonia",
  LV: "Latvia",
  LT: "Lithuania",
  UA: "Ukraine",
  MD: "Moldova",
  BY: "Belarus",
  RU: "Russia",
};

/**
 * Date each Eastern European country became a contracting state of the EPC (EPO, "Member states",
 * read 22.12.2026). An EP application filed before that date does not designate the country.
 */
export const EPC_SINCE: Record<string, string> = {
  BG: "2002-07-01",
  CZ: "2002-07-01",
  EE: "2002-07-01",
  SK: "2002-07-01",
  SI: "2002-12-01",
  HU: "2003-01-01",
  RO: "2003-03-01",
  PL: "2004-03-01",
  LT: "2004-12-01",
  LV: "2005-07-01",
  HR: "2008-01-01",
  MD: "2026-06-01",
};

/** EU member states among them (EU data protection and SPC regulation apply). */
export const EU_EAST = ["PL", "CZ", "SK", "HU", "RO", "BG", "HR", "SI", "EE", "LV", "LT"];

/** Eurasian patents (EA) take effect in these target countries (Eurasian Patent Convention members). */
export const EAPC_TARGETS = ["RU", "BY"];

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
  /**
   * National event carried by an EP event (code REG, L500EP): the country, the office's own event
   * code and the EPO's description of that code, e.g. SK / SPCF / "FILING OF AN SPC".
   */
  ref?: { country: string | null; code: string | null; description: string | null } | null;
}

/** What a national office's own publication says about the application (Brazil: INPI's gazette; UAE: patent register). */
export interface NationalRecord {
  source: string;
  /** Last gazette issue read; null for a register looked up on `asOf`. */
  issue: number | null;
  asOf: ISODate;
  title: string | null;
  holder: string | null;
  divisionalOf: string | null;
  filed: ISODate | null;
  /** Status the office's register states itself (UAE). */
  status?: { code: "granted" | "examination" | "refused" | "withdrawn" | "lapsed" | "undetermined"; date: ISODate | null; basis: string; verified?: boolean };
}

export interface FamilyMember {
  familyId: string | null;
  publication: DocRef;
  application: DocRef | null;
  priorities: DocRef[];
  legal: LegalEvent[];
  national?: NationalRecord;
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

function refEvent(v: unknown): Pick<LegalEvent, "ref"> {
  const n = arr(v)[0];
  const country = text(n?.L501EP);
  const code = text(n?.L502EP);
  const node = n?.L502EP as Node | undefined;
  const description = node && typeof node === "object" ? ((node["@_descData"] as string | undefined)?.trim() || null) : null;
  return country || code ? { ref: { country, code, description } } : {};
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
      ...refEvent(l.L500EP),
    })),
  }));
  return {
    totalResultCount: Number.isFinite(total) ? total : null,
    legalRequested: fam["@_legal"] === "true",
    members,
  };
}

export const isLatin = (m: FamilyMember) => !!m.publication.country && m.publication.country in LATIN_AMERICA;
