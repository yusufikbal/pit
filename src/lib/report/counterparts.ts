/**
 * Counterparts of one EP / WO publication in the target countries: which national, Eurasian or
 * EP-based right exists, its status and its dates. Read from the INPADOC family and legal events
 * and the EP Register status; nothing is assumed where the data is silent (state "unconfirmed" or
 * "none", with the reason).
 */
import { addMonths, compareIso, formatDate } from "../dates";
import { CENTRAL_AMERICA, EAPC_TARGETS, EASTERN_EUROPE, EPC_SINCE, type FamilyMember, type LegalEvent, type PatentFamily } from "../epo/familyParser";
import { nationalStatus } from "../epo/nationalStatus";
import { EPO_REGION, jurisdiction } from "../jurisdictions/registry";
import { buildLatinResult, deriveStatus, relationOf, termReference, type LatinApplication, type LatinStatusCode } from "../latin/buildLatin";
import { grantedSpcs, spcEvents } from "../spc/fromLegal";
import type { ISODate, LegalStatusCode } from "../types";

export type RightState = "in-force" | "granted" | "pending" | "window" | "unconfirmed" | "none" | "ended";

export interface RightLine {
  state: RightState;
  /** Short status in Turkish, e.g. "Yürürlükte". */
  label: string;
  route: string;
  /** Publications of the counterpart (or the EP number for an EP-based right). */
  numbers: { number: string; date: ISODate | null }[];
  application: string | null;
  filed: ISODate | null;
  granted: ISODate | null;
  /** End of the 20-year term (live rights only). */
  expires: ISODate | null;
  endedOn: ISODate | null;
  fee: { date: ISODate | null; year: number | null } | null;
  spc: string | null;
  notes: string[];
  /** EPO records the status was read from, as published. */
  evidence: string[];
  link: string | null;
}

export interface CountryReport {
  code: string;
  name: string;
  group: "CA" | "CAM" | "EEU";
  lines: RightLine[];
  /** Members of the extended family that are not the same filing (may cover other subject-matter). */
  related: RightLine[];
}

export interface PatentReport {
  input: string;
  /** Text and year the requester gave for the patent. */
  note: string | null;
  givenYear: string | null;
  number: string;
  title: string | null;
  applicant: string | null;
  priority: ISODate | null;
  filed: ISODate | null;
  granted: ISODate | null;
  expires: ISODate | null;
  wo: string | null;
  /** EP publication the EP-based rights are read from (the regional phase for a WO number). */
  ep: string | null;
  epStatus: { label: string; tone: "live" | "pending" | "ended" | "unknown"; detail: string | null };
  unitary: string | null;
  otherEps: string[];
  countries: CountryReport[];
  error: string | null;
}

export const COUNTRY_TR: Record<string, string> = {
  CA: "Kanada",
  GT: "Guatemala", BZ: "Belize", HN: "Honduras", SV: "El Salvador", NI: "Nikaragua", CR: "Kosta Rika", PA: "Panama",
  PL: "Polonya", CZ: "Çekya", SK: "Slovakya", HU: "Macaristan", RO: "Romanya", BG: "Bulgaristan", HR: "Hırvatistan", SI: "Slovenya",
  EE: "Estonya", LV: "Letonya", LT: "Litvanya", UA: "Ukrayna", MD: "Moldova", BY: "Belarus", RU: "Rusya",
};

/** European patents could be validated in Moldova from this date until it joined the EPC. */
const MD_VALIDATION_SINCE = "2015-11-01";
/** States of the Unitary Patent system, for reading state lists in the events. */
const UP_STATES = ["AT", "BE", "BG", "DE", "DK", "EE", "FI", "FR", "IT", "LT", "LU", "LV", "MT", "NL", "PT", "RO", "SE", "SI"];
/** Target countries in the Unitary Patent system: a unitary patent covers a state only if registered from this date on. */
const UP_SINCE: Record<string, ISODate> = { BG: "2023-06-01", EE: "2023-06-01", LV: "2023-06-01", LT: "2023-06-01", SI: "2023-06-01", RO: "2024-09-01" };
const EAPC_STATES = ["AM", "AZ", "BY", "KG", "KZ", "MD", "RU", "TJ", "TM"];

const EP_LABEL: Partial<Record<LegalStatusCode, { label: string; tone: PatentReport["epStatus"]["tone"] }>> = {
  NO_OPPOSITION_FILED: { label: "Tescilli — itiraz yok", tone: "live" },
  OPPOSITION_PERIOD_OPEN: { label: "Tescilli — itiraz süresi açık", tone: "live" },
  OPPOSITION_PENDING: { label: "Tescilli — itiraz sürüyor", tone: "live" },
  OPPOSITION_REJECTED: { label: "Tescilli — itiraz reddedildi", tone: "live" },
  MAINTAINED_AS_GRANTED: { label: "Tescilli — itiraz sonrası aynen korundu", tone: "live" },
  MAINTAINED_AS_AMENDED: { label: "Tescilli — itiraz sonrası değiştirilerek korundu", tone: "live" },
  REVOKED_APPEAL_PERIOD_OPEN: { label: "İptal edildi — temyiz süresi açık", tone: "live" },
  APPEAL_PENDING: { label: "Tescilli — temyiz sürüyor", tone: "live" },
  APPEAL_WITHDRAWN: { label: "Tescilli — temyiz geri çekildi", tone: "live" },
  APPEAL_DISMISSED: { label: "Tescilli — temyiz reddedildi", tone: "live" },
  REMITTED_TO_OPPOSITION_DIVISION: { label: "Tescilli — itiraz birimine geri gönderildi", tone: "live" },
  FINALLY_REVOKED: { label: "Kesin olarak iptal edildi", tone: "ended" },
  UNDER_EXAMINATION: { label: "Başvuru incelemede", tone: "pending" },
  GRANT_INTENDED: { label: "Tescil edilmek üzere", tone: "pending" },
  APPLICATION_PUBLISHED: { label: "Başvuru yayımlandı", tone: "pending" },
  APPLICATION_REFUSED: { label: "Başvuru reddedildi", tone: "ended" },
  APPLICATION_WITHDRAWN: { label: "Başvuru geri çekildi", tone: "ended" },
};

const NATIONAL: Record<LatinStatusCode, { state: RightState; label: string }> = {
  granted: { state: "granted", label: "Tescilli" },
  "grant-intended": { state: "pending", label: "Tescil edilmek üzere" },
  refused: { state: "ended", label: "Reddedildi" },
  "refusal-appealed": { state: "pending", label: "Reddedildi — itirazda" },
  withdrawn: { state: "ended", label: "Geri çekildi / terk edildi" },
  lapsed: { state: "ended", label: "Düştü" },
  "grant-cancelled": { state: "ended", label: "Tescili iptal edildi" },
  undetermined: { state: "unconfirmed", label: "Başvuru var — sonucu belirsiz" },
  published: { state: "unconfirmed", label: "Başvuru yayımlandı — sonucu bilinmiyor" },
};

const ORDER: RightState[] = ["in-force", "granted", "pending", "window", "unconfirmed", "ended", "none"];
const espacenet = (n: string) => `https://worldwide.espacenet.com/patent/search?q=pn%3D${encodeURIComponent(n)}`;
const d = (x: ISODate | null | undefined) => (x ? formatDate(x) : "tarihi yazmayan");
const upper = (e: LegalEvent) => (e.description ?? "").toUpperCase();
const pubNo = (m: FamilyMember) => `${m.publication.country}${m.publication.docNumber}${m.publication.kind ?? ""}`;

const empty = (state: RightState, label: string, route: string, notes: string[]): RightLine => ({
  state, label, route, numbers: [], application: null, filed: null, granted: null, expires: null, endedOn: null, fee: null, spc: null, notes, evidence: [], link: null,
});

/** One event as evidence: date, code, description and the free text the office added. */
export function eventLine(e: LegalEvent): string {
  const extra = e.text
    .map((t) => (e.description && t.includes(e.description) ? t.slice(t.indexOf(e.description) + e.description.length) : t).replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" · ");
  return `${d(e.date)} · ${e.code}${e.description ? ` ${e.description}` : ""}${extra ? ` — ${extra}` : ""}`.slice(0, 420);
}

/** Two-letter codes of `known` written in the event's text (the description itself is left out). */
function statesIn(e: LegalEvent, known: string[]): string[] {
  const t = e.text.map((x) => (e.description && x.includes(e.description) ? x.slice(x.indexOf(e.description) + e.description.length) : x)).join(" ");
  return known.filter((c) => new RegExp(`\\b${c}\\b`).test(t));
}

interface EpBasis {
  doc: string;
  number: string;
  members: FamilyMember[];
  events: LegalEvent[];
  filed: ISODate | null;
  granted: ISODate | null;
  term: ISODate | null;
  tone: PatentReport["epStatus"]["tone"];
  label: string;
  unitary: { registeredOn: ISODate | null; states: string[]; endedOn: ISODate | null; event: LegalEvent } | null;
}

function unitaryOf(events: LegalEvent[]): EpBasis["unitary"] {
  const reg = events.filter((e) => e.code === "U07" || /UNITARY EFFECT REGISTERED/.test(upper(e))).sort((a, b) => compareIso(a.date, b.date)).at(-1);
  if (!reg) return null;
  const end = events.find((e) => /UNITARY/.test(upper(e)) && /LAPSE|REVOK|SURRENDER|CEASED|EXPIR/.test(upper(e)) && compareIso(e.date, reg.date) >= 0);
  return { registeredOn: reg.date, states: statesIn(reg, UP_STATES), endedOn: end?.date ?? null, event: reg };
}

/** A national or Eurasian application of the family as a line. */
function nationalLine(a: LatinApplication, route: string, today: ISODate): RightLine {
  const st = NATIONAL[a.status.code];
  const utility = a.publications.some((p) => /^[UY]/.test(p.kind ?? ""));
  const grant = a.publications.filter((p) => /^[BC]/.test(p.kind ?? "")).at(-1)?.date ?? null;
  const expired = !!a.termEnd && a.termEnd < today;
  const live = st.state !== "ended" && !expired;
  const eff = /Effective DATE\s+(\d{4})(\d{2})(\d{2})/i.exec(a.lastEvent?.text.join(" ") ?? "");
  const notes: string[] = [];
  if (st.state === "granted" && live) notes.push("EPO verisinde düşme kaydı yok. Yıllık ücretlerin ödendiği ulusal sicilden teyit edilmeli.");
  if (st.state === "unconfirmed") notes.push("EPO verisinde bu başvurunun sonucunu bildiren bir kayıt yok; ulusal sicilden bakılmalı.");
  if (utility) notes.push("Faydalı model: 20 yıllık süre uygulanmaz.");
  for (const f of a.flags) notes.push(f.kind === "nullity" ? `Hükümsüzlük davası kaydı (${d(f.date)}).` : `Dava kaydı (${d(f.date)}).`);
  return {
    state: expired && st.state !== "ended" ? "ended" : st.state,
    label: expired && st.state !== "ended" ? "Süresi doldu" : st.label,
    route,
    numbers: a.publications.map((p) => ({ number: p.number, date: p.date })),
    application: a.applicationNumber,
    filed: a.filingDate,
    granted: grant ?? (a.status.code === "granted" ? a.status.date : null),
    expires: live && !utility ? a.termEnd : null,
    endedOn: st.state === "ended" ? (eff ? `${eff[1]}-${eff[2]}-${eff[3]}` : a.status.date) : expired ? a.termEnd : null,
    fee: null,
    spc: null,
    notes,
    evidence: a.events.slice(-4).reverse().map(eventLine),
    link: a.espacenetUrl,
  };
}

/** A Eurasian patent in one country: lapses are recorded per state, so they are read per state. */
function eurasianLine(a: LatinApplication, cc: string, name: string, today: ISODate): RightLine {
  const perState = (e: LegalEvent) => e.code === "MM4A" || /(DESIGNATED|CONTRACTING) STATE/.test(upper(e));
  const rest = a.events.filter((e) => !perState(e));
  const lapses = a.events.filter((e) => perState(e) && /LAPSE|NON[- ]?PAYMENT|CEASE|TERMINAT/.test(upper(e)));
  const status = deriveStatus(rest, a.publications, "EA");
  const line = nationalLine({ ...a, status, termEnd: a.termEnd ?? termFromFiling(a), lastEvent: rest.at(-1) ?? null }, "Avrasya patenti (EA)", today);
  line.evidence = [...lapses.slice(-3).reverse(), ...rest.slice(-3).reverse()].map(eventLine);
  if (line.state === "ended") return line;
  const here = lapses.filter((e) => statesIn(e, EAPC_STATES).includes(cc)).at(-1);
  const silent = lapses.filter((e) => !statesIn(e, EAPC_STATES).length).at(-1);
  if (here) return { ...line, state: "ended", label: "Düştü", endedOn: here.date, expires: null, notes: [`Avrasya patenti ${name} için yıllık ücret ödenmediğinden düşmüş.`] };
  if (silent) return { ...line, state: "unconfirmed", label: "Düşme kaydı var — ülke belirsiz", notes: [`Avrasya patentinde ${d(silent.date)} tarihli bir düşme kaydı var; kayıtta hangi ülkeler için olduğu yazmıyor.`] };
  if (lapses.length && line.state === "granted") line.notes.unshift(`Patent başka Avrasya ülkelerinde düşmüş (${[...new Set(lapses.flatMap((e) => statesIn(e, EAPC_STATES)))].join(", ")}); ${name} için düşme kaydı yok.`);
  return line;
}

const termFromFiling = (a: LatinApplication) => (a.filingDate ? addMonths(a.filingDate, 240) : null);

/** The EP patent (or its regional phase) in one EPC / validation state. */
function epLine(fam: PatentFamily, ep: EpBasis, cc: string, name: string, today: ISODate): RightLine | null {
  const base: RightLine = {
    ...empty("unconfirmed", "", "Avrupa patenti (EP)", []),
    numbers: [{ number: ep.number, date: ep.granted }],
    filed: ep.filed,
    granted: ep.granted,
    expires: ep.term,
    link: espacenet(`EP${ep.doc}`),
  };
  const since = EPC_SINCE[cc];
  if (!since || !ep.filed) return null;
  if (ep.tone === "ended") return { ...base, state: "ended", label: ep.label, expires: null, notes: ["EP kaydı sona erdiği için bu ülkede EP'ye dayalı koruma yok."] };

  // Moldova: before it joined the EPC, only by a validation request.
  if (cc === "MD" && ep.filed < since) {
    if (ep.filed < MD_VALIDATION_SINCE) return null;
    const req = ep.events.filter((e) => /VALIDATION/.test(upper(e)) && /REQUEST/.test(upper(e)));
    const asked = req.filter((e) => statesIn(e, ["MD"]).length).at(-1);
    const reported = nationalStatus(fam, ep.doc, cc, ep.granted).state !== "no-report" || fam.members.some((m) => m.publication.country === "MD" && /^T/.test(m.publication.kind ?? ""));
    if (!asked && !reported)
      return { ...base, ...empty("none", "Karşılık bulunamadı", "Avrupa patenti (EP)", ["EP başvurusu Moldova'yı yalnızca validasyon talebiyle kapsayabilir; EPO verisinde Moldova için validasyon talebi görünmüyor."]) };
    if (asked) base.evidence.push(eventLine(asked));
  } else if (ep.filed < since) return null;

  if (!ep.granted) {
    if (ep.tone === "unknown") return { ...base, label: "EP durumu alınamadı", notes: ["EP Register durumu okunamadı."] };
    return { ...base, state: "pending", label: "EP başvurusu sürüyor", notes: [`EP tescil edilirse ${name} için validasyon yapılabilir. Süre: EP başvuru tarihi + 20 yıl.`] };
  }
  if (base.expires && base.expires < today) return { ...base, state: "ended", label: "Süresi doldu", endedOn: base.expires, expires: null };

  const spc = grantedSpcs(spcEvents(fam).filter((e) => e.publication.startsWith(`EP${ep.doc}`))).find((s) => s.country === cc);
  if (spc && spc.state !== "ended") base.spc = `${spc.state === "granted" ? "SPC verilmiş" : "SPC başvurusu var"}${spc.expires ? ` (${d(spc.expires)})` : ""}`;

  // The event normally lists the states; without a list the date of registration decides.
  const up = ep.unitary;
  const covered = !!up && (up.states.length ? up.states.includes(cc) : !!UP_SINCE[cc] && !!up.registeredOn && up.registeredOn >= UP_SINCE[cc]);
  if (up && covered && up.endedOn)
    return { ...base, state: "ended", label: "Üniter patent sona erdi", route: "Üniter patent (UP)", endedOn: up.endedOn, expires: null, evidence: [eventLine(up.event)] };
  if (up && covered)
    return { ...base, state: "in-force", label: "Yürürlükte (üniter patent)", route: "Üniter patent (UP)", notes: [`Üniter etki ${d(up.registeredOn)} tarihinde tescil edildi ve ${name} ülkesini kapsıyor. Yıllık ücretler EPO'ya merkezi olarak ödenir.`], evidence: [eventLine(up.event)] };

  const own = ep.events.filter((e) => new RegExp(`Ref Country Code\\s+${cc}\\b`).test(e.text.join(" ")));
  base.evidence.push(...own.slice(-4).reverse().map(eventLine));
  const st = nationalStatus(fam, ep.doc, cc, ep.granted);
  const docs = fam.members.filter((m) => m.publication.country === cc && /^T/.test(m.publication.kind ?? "") && relationOf(m, ep.members) === "direct");
  if (docs.length) base.numbers = [...base.numbers, ...docs.map((m) => ({ number: pubNo(m), date: m.publication.date }))];
  if (st.state === "lapsed")
    return st.neverValidated && !docs.length
      ? { ...base, state: "ended", label: "Valide edilmedi", endedOn: st.date, expires: null, notes: ["Çeviri sunulmadığı veya ücret ödenmediği için EP bu ülkede hüküm doğurmamış."] }
      : { ...base, state: "ended", label: "Düştü", endedOn: st.date, expires: null, notes: ["Ulusal ofis, patentin düştüğünü EPO'ya bildirmiş."] };
  if (st.state === "in-force")
    return { ...base, state: "in-force", label: "Yürürlükte", fee: { date: st.date, year: st.feeYear }, notes: ["Ulusal ofis, yıllık ücretin ödendiğini EPO'ya bildirmiş."] };
  if (docs.length) return { ...base, state: "granted", label: "Valide edildi", notes: ["EP'nin ulusal çevirisi yayımlanmış. Yıllık ücret veya düşme kaydı EPO verisinde yok."] };
  const recent = addMonths(ep.granted, 18) > today;
  return {
    ...base,
    state: "unconfirmed",
    label: "Validasyon teyit edilmedi",
    notes: [
      `EP tescilli ama ${name} için validasyon, ücret veya düşme bildirimi EPO verisinde yok; ulusal sicilden bakılmalı.`,
      ...(recent ? [`EP yeni tescil edildi (${d(ep.granted)}); genel validasyon süresi tescilden itibaren 3 aydır ve ulusal bildirimler gecikebilir.`] : []),
    ],
  };
}

/** No member in the EPO data: what the PCT route says about the country. */
function missingLine(cc: string, name: string, wo: { number: string; priority: ISODate; filed: ISODate | null } | null, today: ISODate, viaEp: boolean): RightLine {
  const months = viaEp ? EPO_REGION.nationalPhaseMonths : (jurisdiction(cc)?.nationalPhaseMonths ?? null);
  if (!wo || !months) return empty("none", "Karşılık bulunamadı", "—", [`EPO patent ailesinde ${name} kaydı yok; ulusal sicilden teyit edilmeli.`]);
  const deadline = addMonths(wo.priority, months);
  const what = viaEp ? "EP bölgesel aşama" : "ulusal aşama";
  if (deadline >= today) return empty("window", viaEp ? "EP yolu hâlâ açık" : "Ulusal aşama hâlâ açık", "PCT", [`${wo.number} için ${what} süresi ${d(deadline)} tarihine kadar açık (öncelik + ${months} ay).`]);
  return empty("none", "Karşılık bulunamadı", "PCT", [
    `${wo.number} için ${what} süresi ${d(deadline)} tarihinde doldu (öncelik + ${months} ay); EPO verisinde ${name} kaydı yok.`,
    ...(addMonths(deadline, 18) > today ? ["Süre yeni doldu: yapılmış bir giriş henüz yayımlanmamış olabilir."] : []),
  ]);
}

export interface ReportInput {
  input: string;
  note: string | null;
  givenYear: string | null;
  anchor: { country: string; docNumber: string };
  family: PatentFamily;
  /** EP Register reading of `ep` (null when it could not be read). */
  register: { code: LegalStatusCode; epoText: string | null; title: string | null; applicant: string | null } | null;
  biblio: { title: string | null; applicant: string | null } | null;
  /** Canadian patent number → expiry in the Health Canada Patent Register. */
  hcListed?: Map<string, { expires: string | null; brands: string[] }>;
  today: ISODate;
}

/** The EP publication number (digits) behind the EP-based rights: the EP itself, or the WO's regional phase. */
export function epDocOf(family: PatentFamily, anchor: { country: string; docNumber: string }): string | null {
  if (anchor.country === "EP") return anchor.docNumber;
  const own = family.members.filter((m) => m.publication.country === anchor.country && m.publication.docNumber === anchor.docNumber);
  return family.members.find((m) => m.publication.country === "EP" && relationOf(m, own) === "direct")?.publication.docNumber ?? null;
}

export function buildPatentReport(x: ReportInput): PatentReport {
  const { family: fam, anchor, today } = x;
  const own = fam.members.filter((m) => m.publication.country === anchor.country && m.publication.docNumber === anchor.docNumber);
  const priorities = own.flatMap((m) => m.priorities).filter((p) => p.date).map((p) => ({ date: p.date!, wo: p.country === "WO" }));
  const filed = termReference(own, anchor.country).date;
  const priority = priorities.filter((p) => !p.wo).map((p) => p.date).sort()[0] ?? priorities.map((p) => p.date).sort()[0] ?? filed;
  const woMember = anchor.country === "WO" ? own[0] : fam.members.find((m) => m.publication.country === "WO" && relationOf(m, own) === "direct");
  const wo = woMember && priority ? { number: `WO${woMember.publication.docNumber}`, priority, filed: woMember.application?.date ?? null } : null;

  // EP basis
  const epDoc = epDocOf(fam, anchor);
  let ep: EpBasis | null = null;
  if (epDoc) {
    const members = fam.members.filter((m) => m.publication.country === "EP" && m.publication.docNumber === epDoc);
    const seen = new Set<string>();
    const events = members
      .flatMap((m) => m.legal)
      .filter((e) => {
        const k = `${e.code}|${e.date}|${e.text.join(" ")}`;
        return seen.has(k) ? false : (seen.add(k), true);
      })
      .sort((a, b) => compareIso(a.date, b.date));
    const grant = members.filter((m) => /^B/.test(m.publication.kind ?? "")).sort((a, b) => compareIso(a.publication.date, b.publication.date));
    const epFiled = termReference(members, "EP").date;
    const st = x.register ? EP_LABEL[x.register.code] : undefined;
    ep = {
      doc: epDoc,
      number: `EP${epDoc}${grant.at(-1)?.publication.kind ?? members.at(-1)?.publication.kind ?? ""}`,
      members,
      events,
      filed: epFiled,
      granted: grant[0]?.publication.date ?? null,
      term: epFiled ? addMonths(epFiled, 240) : null,
      tone: st?.tone ?? (grant.length ? "live" : "unknown"),
      label: st?.label ?? (grant.length ? "Tescilli" : "Durumu okunamadı"),
      unitary: unitaryOf(events),
    };
  }

  const national = (["canada", "latin", "east"] as const).flatMap((r) => {
    const b = buildLatinResult(fam, x.input, anchor, new Date(`${today}T00:00:00Z`), r);
    return [...b.direct, ...b.related];
  });
  // National publications of the EP itself (translations, kind T): evidence of validation, not applications.
  const apps = national.filter((a) => !a.publications.every((p) => /^T/.test(p.kind ?? "")));

  const one = (cc: string, name: string, group: CountryReport["group"]): CountryReport => {
    const lines: RightLine[] = [];
    const related: RightLine[] = [];
    for (const a of apps.filter((q) => q.country === cc)) {
      const line = nationalLine(a, "Ulusal", today);
      if (cc === "CA")
        for (const p of a.publications) {
          const hc = x.hcListed?.get(p.number.replace(/\D/g, "").slice(0, 7));
          if (hc && !line.notes.some((n) => n.startsWith("Health Canada"))) line.notes.push(`Health Canada Patent Register'da listeli${hc.brands.length ? `: ${hc.brands.join(", ")}` : ""}${hc.expires ? ` (bitiş ${d(hc.expires)})` : ""}.`);
        }
      (a.relation === "direct" ? lines : related).push(line);
    }
    if (EAPC_TARGETS.includes(cc)) for (const a of apps.filter((q) => q.country === "EA")) (a.relation === "direct" ? lines : related).push(eurasianLine(a, cc, name, today));
    if (EPC_SINCE[cc] && ep) {
      const l = epLine(fam, ep, cc, name, today);
      if (l && !(l.state === "none" && lines.length)) lines.push(l);
    }
    if (!lines.length) lines.push(missingLine(cc, name, wo, today, !!EPC_SINCE[cc] && cc !== "MD"));
    const rank = (l: RightLine) => ORDER.indexOf(l.state);
    return { code: cc, name, group, lines: lines.sort((a, b) => rank(a) - rank(b)), related: related.sort((a, b) => rank(a) - rank(b)) };
  };
  const list = (codes: string[], group: CountryReport["group"]) => codes.map((cc) => one(cc, COUNTRY_TR[cc] ?? cc, group));

  const otherEps = [
    ...new Set(
      fam.members
        .filter((m) => m.publication.country === "EP" && m.publication.docNumber !== epDoc && relationOf(m, own) === "direct")
        .map((m) => `EP${m.publication.docNumber}`),
    ),
  ];
  const up = ep?.unitary;
  return {
    input: x.input,
    note: x.note,
    givenYear: x.givenYear,
    number: anchor.country === "EP" ? (ep?.number ?? x.input) : own[0] ? pubNo(own[0]) : x.input,
    title: x.register?.title ?? x.biblio?.title ?? null,
    applicant: x.register?.applicant ?? x.biblio?.applicant ?? null,
    priority: priority ?? null,
    filed,
    granted: ep?.granted ?? null,
    expires: ep?.tone === "ended" && anchor.country === "EP" ? null : filed ? addMonths(filed, 240) : null,
    wo: wo?.number ?? null,
    ep: anchor.country === "EP" ? null : (ep?.number ?? null),
    epStatus: ep
      ? { label: ep.label, tone: ep.tone, detail: x.register?.epoText ?? null }
      : { label: "EP bölgesel aşama kaydı yok", tone: "unknown", detail: null },
    unitary: up ? `Üniter etki ${d(up.registeredOn)} tarihinde tescil edildi${up.endedOn ? `, ${d(up.endedOn)} tarihinde sona erdi` : ""}${up.states.length ? ` (${up.states.join(", ")})` : " — kapsanan ülkeler EPO olayında yazmıyor"}` : null,
    otherEps,
    countries: [...list(["CA"], "CA"), ...list(Object.keys(CENTRAL_AMERICA), "CAM"), ...list(Object.keys(EASTERN_EUROPE), "EEU")],
    error: null,
  };
}
