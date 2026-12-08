/**
 * Supplementary protection certificates (SPC) from the INPADOC legal events of
 * an EP patent's family (OPS family service, legal constituent). National
 * offices report SPC filings, grants, extensions and expiries as legal events;
 * coverage differs by office. Events are kept as published (code, date, text).
 */
import type { FamilyMember, LegalEvent, PatentFamily } from "../epo/familyParser";

const SPC = /SUPPLEMENTARY PROTECTION|\bSPC\b|SCHUTZZERTIFIKAT|CERTIFICAT COMPL[EÉ]MENTAIRE|CERTIFICADO COMPLEMENTARIO|CERTIFICATO COMPLEMENTARE|AANVULLEND BESCHERMINGSCERTIFICAAT/i;

export interface SpcEvent {
  country: string;
  publication: string;
  date: string | null;
  code: string;
  description: string | null;
  text: string[];
}

export function isSpcEvent(e: LegalEvent): boolean {
  return /^SPC/i.test(e.code) || SPC.test(e.description ?? "") || e.text.some((t) => SPC.test(t));
}

export function spcEvents(family: PatentFamily): SpcEvent[] {
  const out: SpcEvent[] = [];
  const seen = new Set<string>();
  for (const m of family.members as FamilyMember[]) {
    for (const e of m.legal) {
      if (!isSpcEvent(e)) continue;
      // The EP record carries events for each designated state; the country of the event is in its raw text.
      const country = e.country ?? /^([A-Z]{2})\s/.exec(e.text[0] ?? "")?.[1] ?? m.publication.country ?? "?";
      const key = `${country}|${e.code}|${e.date}|${e.text.join(" ")}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        country,
        publication: `${m.publication.country}${m.publication.docNumber}${m.publication.kind ?? ""}`,
        date: e.date,
        code: e.code,
        description: e.description,
        text: e.text.map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean),
      });
    }
  }
  return out.sort((a, b) => a.country.localeCompare(b.country) || (a.date ?? "").localeCompare(b.date ?? ""));
}

/* ------------------------------------------------------------------ */
/* Granted SPCs per country                                            */
/* ------------------------------------------------------------------ */

/** INPADOC codes used by several offices: SPCF / CTFF = filed, SPCG / CTFG = granted. */
const CODE_FILED = /^(SPCF|CTFF)$/i;
const CODE_GRANTED = /^(SPCG|CTFG)$/i;
const FILED = /\b(FILED|FILING|LODGED|APPLICATIONS?|APPLIED|REQUESTS?|REQUESTED|ANMELDUNG|ANTRAG|DEMANDE|AANVRAAG|SOLICITUD|DOMANDA|PEDIDO)\b/;
const GRANTED = /\b(GRANT|GRANTED|ISSUED?|DELIVERED|ERTEILT|ERTEILUNG|D[EÉ]LIVR[EÉ]E?|OCTROY[EÉ]E?|VERLEEND|CONCEDID[OA]|RILASCIAT[OA]|CONCESS[OA])\b/;
const REFUSED = /\b(REFUS\w*|REJECT\w*|DENIED|WITHDRAW\w*|ABANDON\w*|DISMISS\w*)\b/;
const ENDED = /\b(LAPSE\w*|EXPIR\w*|CEASE\w*|REVOK\w*|REVOCATION|INVALID\w*|NULLITY|SURRENDER\w*|TERMINAT\w*|ANNUL\w*)\b/;

export type SpcStepKind = "filed" | "granted" | "refused" | "ended" | "other";

/** What one SPC event says, read from its code and English description (not from free text). */
export function spcStep(e: Pick<SpcEvent, "code" | "description">): SpcStepKind {
  const d = (e.description ?? "").toUpperCase();
  if (CODE_GRANTED.test(e.code)) return "granted";
  if (CODE_FILED.test(e.code)) return "filed";
  if (REFUSED.test(d)) return "refused";
  if (ENDED.test(d)) return "ended";
  if (GRANTED.test(d) && !FILED.test(d)) return "granted";
  if (FILED.test(d)) return "filed";
  return "other";
}

export interface SpcCountry {
  country: string;
  /** "granted": an SPC grant is recorded; "ended": granted, then lapsed / expired / revoked. */
  state: "granted" | "ended";
  grantedOn: string | null;
  endedOn: string | null;
  /** Product name and expiry, when the office wrote them in the event text. */
  product: string | null;
  expires: string | null;
}

function freeText(e: SpcEvent): string {
  return e.text.map((t) => /Free Format Text\s+(.*)$/i.exec(t)?.[1] ?? "").join(" ");
}

/**
 * Countries with a granted SPC. Filings, pending and refused applications are left out:
 * a country counts only when a grant event is recorded.
 */
export function grantedSpcs(events: SpcEvent[]): SpcCountry[] {
  const by = new Map<string, SpcEvent[]>();
  for (const e of events) by.set(e.country, [...(by.get(e.country) ?? []), e]);
  const out: SpcCountry[] = [];
  for (const [country, list] of by) {
    const sorted = [...list].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
    const grants = sorted.filter((e) => spcStep(e) === "granted");
    if (!grants.length) continue;
    const first = grants[0];
    const end = sorted.find((e) => spcStep(e) === "ended" && (e.date ?? "") >= (first.date ?? ""));
    const text = sorted.map(freeText).join(" ");
    const product = /PRODUCT NAME:?\s*([^;]+?)(?:;|\s+REGISTRATION|\s+SPC\b|$)/i.exec(text)?.[1]?.trim() ?? null;
    const ex = /EXPIR\w*(?:\s+DATE)?\s*:?\s*(\d{4})-?(\d{2})-?(\d{2})/i.exec(text);
    out.push({
      country,
      state: end ? "ended" : "granted",
      grantedOn: first.date,
      endedOn: end?.date ?? null,
      product,
      expires: ex ? `${ex[1]}-${ex[2]}-${ex[3]}` : null,
    });
  }
  return out.sort((a, b) => a.country.localeCompare(b.country));
}
