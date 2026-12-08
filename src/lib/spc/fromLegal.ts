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
