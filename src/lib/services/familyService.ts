import "server-only";
import { TtlCache } from "../epo/cache";
import { opsGet } from "../epo/client";
import { EpoError } from "../epo/errors";
import { FamilyParseError, parseFamilyXml, type PatentFamily } from "../epo/familyParser";
import { persistent } from "../persistentCache";


const cache = new TtlCache<PatentFamily>(6 * 3600 * 1000, 100);

/**
 * INPADOC extended family of a publication (EP, WO or national) or of a PCT application
 * (type "application", epodoc WO2014EP068913), with INPADOC legal events for every member.
 */
export async function getFamilyWithLegal(num: { epodoc: string; type?: "publication" | "application"; display?: string }): Promise<PatentFamily> {
  const kind = num.type === "application" ? "application" : "publication";
  const key = `${kind}:${num.epodoc}`;
  const hit = cache.get(key);
  if (hit) return hit;
  // Kept for 3 days across server instances and deployments (legal events change slowly); saves EPO quota.
  const fam = await persistent(["ops-family-v1", kind, num.epodoc], 3 * 24 * 3600, () => fetchFamily(num, kind));
  cache.set(key, fam);
  return fam;
}

async function fetchFamily(num: { epodoc: string; display?: string }, kind: "publication" | "application"): Promise<PatentFamily> {
  const path = (epodoc: string) => `/rest-services/family/${kind}/epodoc/${encodeURIComponent(epodoc)}/legal`;
  let xml: string;
  try {
    xml = (await opsGet(path(num.epodoc), "application/xml")).body;
  } catch (e) {
    // A PCT application written differently from the EPO's own form: let the EPO number service convert it.
    if (kind !== "application" || !num.display || !(e instanceof EpoError)) throw e;
    const converted = await convertPctNumber(num.display);
    if (!converted || converted === num.epodoc) throw e;
    xml = (await opsGet(path(converted), "application/xml")).body;
  }
  let fam: PatentFamily;
  try {
    fam = parseFamilyXml(xml);
  } catch (e) {
    if (e instanceof FamilyParseError) {
      throw new EpoError("EPO_API_UNAVAILABLE", "The EPO returned family data that could not be interpreted.", 502, undefined, e.message);
    }
    throw e;
  }
  return fam;
}

/**
 * The WO publication of a PCT application (for "PCT/EP2014/068913": the family's WO member whose
 * application number is that PCT application; with a single WO member, that one).
 */
export function woOfPct(fam: PatentFamily, pct: { number: string }): { country: string; docNumber: string } | null {
  const wos = fam.members.filter((m) => m.publication.country === "WO" && m.publication.docNumber);
  const target = pctKey(pct.number);
  const own = target ? wos.find((m) => pctKey(m.application?.docNumber ?? "") === target) : undefined;
  const m = own ?? (wos.length === 1 ? wos[0] : null);
  return m ? { country: "WO", docNumber: m.publication.docNumber! } : null;
}

/** "EP2014068913", "2014EP68913", "WO2014EP068913" → "EP2014-68913" (office, year, serial without leading zeros). */
export function pctKey(s: string): string | null {
  const u = s.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(WO|PCT)(?=\d{4}[A-Z]{2}|[A-Z]{2}\d)/, "");
  const a = /^([A-Z]{2})(\d{4})(\d+)$/.exec(u);
  if (a) return `${a[1]}${a[2]}-${Number(a[3])}`;
  const b = /^(\d{4})([A-Z]{2})(\d+)$/.exec(u);
  if (b) return `${b[2]}${b[1]}-${Number(b[3])}`;
  return null;
}

/** EPO number service: a PCT application number as written ("PCT/EP2014/068913") → its epodoc form. */
async function convertPctNumber(original: string): Promise<string | null> {
  try {
    const xml = (await opsGet(`/rest-services/number-service/application/original/${encodeURIComponent(original)}/epodoc`, "application/xml")).body;
    return /<(?:\w+:)?doc-number>\s*([^<\s]+)\s*</.exec(xml.split(/output>/)[1] ?? xml)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** The EP publication of a family (granted B publication first), e.g. for a WO or national number. */
export function epOfFamily(fam: PatentFamily): string | null {
  const eps = fam.members.filter((m) => m.publication.country === "EP" && m.publication.docNumber);
  const granted = eps.find((m) => /^B/.test(m.publication.kind ?? ""));
  const m = granted ?? eps[0];
  return m ? `EP${m.publication.docNumber}` : null;
}
