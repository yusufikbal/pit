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
  if (/^(SPC|CTF[FG]$)/i.test(e.ref?.code ?? "") || SPC.test(e.ref?.description ?? "")) return true;
  return /^SPC/i.test(e.code) || SPC.test(e.description ?? "") || e.text.some((t) => SPC.test(t));
}

export function spcEvents(family: PatentFamily): SpcEvent[] {
  const out: SpcEvent[] = [];
  const seen = new Set<string>();
  for (const m of family.members as FamilyMember[]) {
    for (const e of m.legal) {
      if (!isSpcEvent(e)) continue;
      // The EP record carries events for each designated state; the country of the event is in its raw text.
      // National SPC events on an EP come as REG with the office's country and event code inside.
      const country = e.ref?.country ?? e.country ?? /^([A-Z]{2})\s/.exec(e.text[0] ?? "")?.[1] ?? m.publication.country ?? "?";
      const code = e.ref?.code ?? e.code;
      const key = `${country}|${code}|${e.date}|${e.text.join(" ")}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        country,
        publication: `${m.publication.country}${m.publication.docNumber}${m.publication.kind ?? ""}`,
        date: e.date,
        code,
        description: e.ref?.description ?? e.description,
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
  // Only a granted certificate has a term to change (Regulation 469/2009 art. 18).
  if (/CHANGE OF (THE )?VALIDITY TERM/.test(d)) return "granted";
  if (REFUSED.test(d)) return "refused";
  if (ENDED.test(d)) return "ended";
  if (GRANTED.test(d) && !FILED.test(d)) return "granted";
  if (FILED.test(d)) return "filed";
  return "other";
}

export interface SpcCountry {
  country: string;
  /**
   * "granted": an SPC grant is recorded; "pending": an SPC application is recorded with no grant,
   * refusal or end after it (PIT counts it as granted); "ended": granted, then lapsed / expired / revoked.
   */
  state: "granted" | "pending" | "ended";
  grantedOn: string | null;
  /** Date of the latest SPC application event (pending SPCs). */
  filedOn?: string | null;
  endedOn: string | null;
  /** Product name and expiry, when the office wrote them in the event text. */
  product: string | null;
  expires: string | null;
}

function freeText(e: SpcEvent): string {
  return e.text.map((t) => /Free Format Text\s+(.*)$/i.exec(t)?.[1] ?? "").join(" ");
}

/**
 * SPCs per country: granted (a grant event is recorded), pending (an application is recorded with
 * no later grant, refusal or end — counted by PIT as if granted) and ended. Refused or withdrawn
 * applications are left out.
 */
export function grantedSpcs(events: SpcEvent[]): SpcCountry[] {
  const by = new Map<string, SpcEvent[]>();
  for (const e of events) by.set(e.country, [...(by.get(e.country) ?? []), e]);
  const out: SpcCountry[] = [];
  for (const [country, list] of by) {
    const sorted = [...list].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
    const grants = sorted.filter((e) => spcStep(e) === "granted");
    if (!grants.length) {
      const filed = sorted.filter((e) => spcStep(e) === "filed").at(-1);
      if (!filed) continue;
      const after = sorted.some((e) => (e.date ?? "") >= (filed.date ?? "") && e !== filed && (spcStep(e) === "refused" || spcStep(e) === "ended"));
      if (after) continue;
      const text = sorted.map(freeText).join(" ");
      out.push({
        country,
        state: "pending",
        grantedOn: null,
        filedOn: filed.date,
        endedOn: null,
        product: /PRODUCT NAME:?\s*([^;]+?)(?:;|\s+REGISTRATION|\s+SPC\b|$)/i.exec(text)?.[1]?.trim() ?? null,
        expires: null,
      });
      continue;
    }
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

/* ------------------------------------------------------------------ */
/* SPC term                                                            */
/* ------------------------------------------------------------------ */

const addMonthsIso = (iso: string, months: number): string => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
};

/**
 * Latest end an SPC can give the patent (Regulation (EC) 469/2009 art. 13): first EEA authorisation
 * + 15 years, at most term + 5 years; the term itself when no SPC is possible. Paediatric extension
 * not included.
 */
export function spcEnd(filing: string, firstAuth: string): string {
  const term = addMonthsIso(filing, 240);
  const byAuth = addMonthsIso(firstAuth, 180);
  const cap = addMonthsIso(term, 60);
  const end = byAuth < cap ? byAuth : cap;
  return end > term ? end : term;
}

/**
 * First EEA marketing authorisation as the offices wrote it in the SPC events ("FIRST REGISTRATION:
 * AT 140638 20210426"). Offices differ by days (decision or notification date): the most frequent
 * date, the later one when equal.
 */
export function firstAuthorisation(events: SpcEvent[]): string | null {
  const count = new Map<string, number>();
  for (const e of events) {
    const m = /\bFIRST\b[^:;]*:[^;]*?\b((?:19|20)\d{2})(\d{2})(\d{2})\b/i.exec(freeText(e));
    if (!m || Number(m[2]) > 12 || Number(m[3]) > 31) continue;
    const iso = `${m[1]}-${m[2]}-${m[3]}`;
    count.set(iso, (count.get(iso) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]?.[0] ?? null;
}

/** SPCs PIT counts (granted or applied for, not ended), and how to say so. */
export function countedSpcs(list: SpcCountry[]): { countries: string[]; pendingOnly: boolean; text: string } {
  const live = list.filter((s) => s.state !== "ended");
  const granted = live.filter((s) => s.state === "granted").map((s) => s.country);
  const pending = live.filter((s) => s.state === "pending").map((s) => s.country);
  const parts = [granted.length ? `granted in ${granted.join(", ")}` : "", pending.length ? `applied for in ${pending.join(", ")} (counted as granted)` : ""].filter(Boolean);
  return { countries: [...granted, ...pending], pendingOnly: !granted.length && pending.length > 0, text: parts.length ? `SPC ${parts.join("; ")}` : "" };
}
