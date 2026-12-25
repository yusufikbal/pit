/**
 * Counterparts of one EP / WO publication in the target countries: which national, Eurasian or
 * EP-based right exists, its status and its dates. Read from the INPADOC family and legal events
 * and the EP Register status; nothing is assumed where the data is silent (state "unconfirmed" or
 * "none", with the reason).
 */
import { inpiCode } from "../brazil/inpi";
import { addMonths, compareIso, formatDate } from "../dates";
import { CENTRAL_AMERICA, EAPC_TARGETS, EASTERN_EUROPE, EPC_SINCE, type FamilyMember, type LegalEvent, type PatentFamily } from "../epo/familyParser";
import { nationalStatus } from "../epo/nationalStatus";
import { withReportedPhases } from "../epo/phases";
import { EPO_REGION, jurisdiction } from "../jurisdictions/registry";
import { buildLatinResult, deriveStatus, relationOf, termReference, type LatinApplication, type LatinStatusCode } from "../latin/buildLatin";
import { firstAuthorisation, grantedSpcs, spcEnd, spcEvents } from "../spc/fromLegal";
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
  /** INPADOC family members: which EP of the family they belong to ("EP3468532 karşılığı"). */
  origin?: string | null;
  notes: string[];
}

export interface CountryReport {
  code: string;
  name: string;
  group: "CA" | "BR" | "CAM" | "EEU";
  lines: RightLine[];
  /** Other members of the INPADOC family: not the same filing (may cover other subject-matter). */
  related: RightLine[];
}

export interface PatentReport {
  input: string;
  /** What the patent is: the requester's text, else from the official title. With the year they gave. */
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
  /** The PCT national-phase time limits are open or ended less than 18 months ago: entries may not be published yet. */
  pctNote: string | null;
  countries: CountryReport[];
  /** What the status word alone does not tell about the patent's own counterparts (Brazil: INPI's annulment, appeals, court cases). */
  remarks: string[];
  /** INPI gazette issue the Brazilian data goes up to (null: EPO data only). */
  inpi: { issue: number; asOf: ISODate } | null;
  error: string | null;
}

export const COUNTRY_TR: Record<string, string> = {
  CA: "Kanada", BR: "Brezilya",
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

/** An application without a grant, refusal or withdrawal in the EPO data (the report explains the wording). */
const IN_EXAMINATION = "Başvuru - incelemede";
/** The EP procedure is still running: what every EPC state shows until the grant. */
const EP_IN_EXAMINATION = "EP İncelemede";

const EP_LABEL: Partial<Record<LegalStatusCode, { label: string; tone: PatentReport["epStatus"]["tone"] }>> = {
  NO_OPPOSITION_FILED: { label: "Tescilli", tone: "live" },
  OPPOSITION_PERIOD_OPEN: { label: "Tescilli (itiraz süresi açık)", tone: "live" },
  OPPOSITION_PENDING: { label: "Tescilli (itiraz sürüyor)", tone: "live" },
  OPPOSITION_REJECTED: { label: "Tescilli", tone: "live" },
  MAINTAINED_AS_GRANTED: { label: "Tescilli", tone: "live" },
  MAINTAINED_AS_AMENDED: { label: "Tescilli (itirazda değiştirildi)", tone: "live" },
  REVOKED_APPEAL_PERIOD_OPEN: { label: "İptal edildi (temyiz süresi açık)", tone: "live" },
  APPEAL_PENDING: { label: "Tescilli (temyiz sürüyor)", tone: "live" },
  APPEAL_WITHDRAWN: { label: "Tescilli", tone: "live" },
  APPEAL_DISMISSED: { label: "Tescilli", tone: "live" },
  REMITTED_TO_OPPOSITION_DIVISION: { label: "Tescilli (itiraz sürüyor)", tone: "live" },
  FINALLY_REVOKED: { label: "İptal edildi", tone: "ended" },
  UNDER_EXAMINATION: { label: EP_IN_EXAMINATION, tone: "pending" },
  GRANT_INTENDED: { label: EP_IN_EXAMINATION, tone: "pending" },
  APPLICATION_PUBLISHED: { label: EP_IN_EXAMINATION, tone: "pending" },
  APPLICATION_REFUSED: { label: "Reddedildi", tone: "ended" },
  APPLICATION_WITHDRAWN: { label: "Geri çekildi", tone: "ended" },
};

const NATIONAL: Record<LatinStatusCode, { state: RightState; label: string }> = {
  granted: { state: "granted", label: "Tescilli" },
  "grant-intended": { state: "pending", label: "Başvuru - tescil aşamasında" },
  examination: { state: "pending", label: IN_EXAMINATION },
  refused: { state: "ended", label: "Reddedildi" },
  "refusal-appealed": { state: "pending", label: "Başvuru - ret itirazı" },
  withdrawn: { state: "ended", label: "Geri çekildi" },
  lapsed: { state: "ended", label: "Düştü" },
  "grant-cancelled": { state: "ended", label: "İptal edildi" },
  undetermined: { state: "pending", label: IN_EXAMINATION },
  published: { state: "pending", label: IN_EXAMINATION },
};

/** INPI archives an application (unpaid fee, no reply); only the applicant withdraws one. */
const nationalLabel = (a: LatinApplication) => (a.country === "BR" && /^Archived/.test(a.status.label) ? "Arşivlendi" : NATIONAL[a.status.code].label);

const NEVER_VALIDATED = "Valide edilmedi";
const EP_ROUTE = "Avrupa patenti (EP)";
const ORDER: RightState[] = ["in-force", "granted", "pending", "window", "unconfirmed", "ended", "none"];
const d = (x: ISODate | null | undefined) => (x ? formatDate(x) : "tarihi yazmayan");
const upper = (e: LegalEvent) => (e.description ?? "").toUpperCase();
const pubNo = (m: FamilyMember) => `${m.publication.country}${m.publication.docNumber}${m.publication.kind ?? ""}`;

const empty = (state: RightState, label: string, route: string, notes: string[]): RightLine => ({
  state, label, route, numbers: [], application: null, filed: null, granted: null, expires: null, endedOn: null, fee: null, spc: null, notes,
});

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
  /** Non-EPC states the validation fee was paid for. */
  validation: string[];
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
  if (a.national && st.state === "granted" && live) notes.push(`INPI gazetesinde (RPI ${a.national.issue} dahil) düşme kaydı yok.`);
  else if (st.state === "granted" && live) notes.push("EPO verisinde düşme kaydı yok. Yıllık ücretlerin ödendiği ulusal sicilden teyit edilmeli.");
  if (a.status.code === "undetermined" || a.status.code === "published") notes.push("EPO verisinde bu başvurunun sonucunu bildiren bir kayıt yok; ulusal sicilden bakılmalı.");
  if (utility) notes.push("Faydalı model: 20 yıllık süre uygulanmaz.");
  for (const f of a.flags) if (!f.resolved) notes.push(f.kind === "nullity" ? `Hükümsüzlük ${a.national ? "talebi" : "davası"} kaydı (${d(f.date)}).` : `Dava kaydı (${d(f.date)}).`);
  return {
    state: expired && st.state !== "ended" ? "ended" : st.state,
    label: expired && st.state !== "ended" ? "Süresi doldu" : nationalLabel(a),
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
  };
}

/**
 * One sentence on a Brazilian application when INPI's gazette says more than its status: what was
 * decided on appeal, a nullity request, court cases and whether their outcome is published.
 */
function brazilRemark(a: LatinApplication): string | null {
  if (!a.national) return null;
  const said: string[] = [];
  const open = a.flags.find((f) => f.kind === "nullity" && !f.resolved);
  const refused = a.events.filter((e) => inpiCode(e) === "9.2").at(-1)?.date;
  const word = (a.national.holder ?? "").toUpperCase().split(/[^A-ZÀ-Ý]+/).find((w) => w.length > 3);
  if (a.status.code === "grant-cancelled") said.push(`patent ${d(a.status.date)} tarihinde ${/court/i.test(a.status.label) ? "mahkeme kararıyla" : "INPI tarafından"} iptal edildi`);
  else if (a.status.code === "refusal-appealed" && refused) said.push(`${d(refused)} tarihinde reddedildi; ${d(a.status.date)} tarihli itiraz sonuçlanmadı`);
  else if (/appeal dismissed/i.test(a.status.label)) said.push(`${a.status.code === "refused" ? "ret" : "arşivleme"} kararına itiraz ${d(a.status.date)} tarihinde reddedildi`);
  if (open) said.push(`${d(open.date)} tarihli hükümsüzlük talebi sonuçlanmadı`);
  const court = a.flags.find((f) => f.kind === "litigation" && !f.resolved);
  if (court && (a.status.code === "granted" || (court.date ?? "") >= (a.status.date ?? "")))
    said.push(`${word && court.detail?.toUpperCase().includes(`CLAIMANT: `) && court.detail.toUpperCase().split("·")[0].includes(word) ? "patent sahibinin açtığı dava" : "dava"} kaydı var (${d(court.date)}), sonucu gazetede yok`);
  return said.length ? `Brezilya ${a.applicationNumber.replace(/\s+/g, "")}: ${said.join("; ")}.` : null;
}

/** A Eurasian patent in one country: lapses are recorded per state, so they are read per state. */
function eurasianLine(a: LatinApplication, cc: string, name: string, today: ISODate): RightLine {
  const perState = (e: LegalEvent) => e.code === "MM4A" || /(DESIGNATED|CONTRACTING) STATE/.test(upper(e));
  const rest = a.events.filter((e) => !perState(e));
  const lapses = a.events.filter((e) => perState(e) && /LAPSE|NON[- ]?PAYMENT|CEASE|TERMINAT/.test(upper(e)));
  const status = deriveStatus(rest, a.publications, "EA");
  const line = nationalLine({ ...a, status, termEnd: a.termEnd ?? termFromFiling(a), lastEvent: rest.at(-1) ?? null }, "Avrasya patenti (EA)", today);
  if (line.state === "ended") return line;
  const here = lapses.filter((e) => statesIn(e, EAPC_STATES).includes(cc)).at(-1);
  const silent = lapses.filter((e) => !statesIn(e, EAPC_STATES).length).at(-1);
  if (here) return { ...line, state: "ended", label: "Düştü", endedOn: here.date, expires: null, notes: [`Avrasya patenti ${name} için yıllık ücret ödenmediğinden düşmüş.`] };
  if (silent) return { ...line, state: "unconfirmed", label: "Teyit edilmedi", notes: [`Avrasya patentinde ${d(silent.date)} tarihli bir düşme kaydı var; kayıtta hangi ülkeler için olduğu yazmıyor.`] };
  if (lapses.length && line.state === "granted") line.notes.unshift(`Patent başka Avrasya ülkelerinde düşmüş (${[...new Set(lapses.flatMap((e) => statesIn(e, EAPC_STATES)))].join(", ")}); ${name} için düşme kaydı yok.`);
  return line;
}

const termFromFiling = (a: LatinApplication) => (a.filingDate ? addMonths(a.filingDate, 240) : null);

/** Supplementary protection certificates published by an EPC state's office (WIPO ST.16 kind I). */
const isSpcPublication = (p: { country: string | null; kind: string | null }) => !!EPC_SINCE[p.country ?? ""] && /^I\d?$/.test(p.kind ?? "");

/** The EP patent (or its regional phase) in one EPC / validation state. */
function epLine(fam: PatentFamily, ep: EpBasis, cc: string, name: string, today: ISODate): RightLine | null {
  const base: RightLine = {
    ...empty("unconfirmed", "", EP_ROUTE, []),
    numbers: [{ number: ep.number, date: ep.granted }],
    filed: ep.filed,
    granted: ep.granted,
    expires: ep.term,
  };
  const since = EPC_SINCE[cc];
  if (!since || !ep.filed) return null;
  if (ep.tone === "ended") return { ...base, state: "ended", label: ep.label, expires: null, notes: ["EP kaydı sona erdiği için bu ülkede EP'ye dayalı koruma yok."] };

  // Moldova: before it joined the EPC, only by a validation request.
  if (cc === "MD" && ep.filed < since) {
    if (ep.filed < MD_VALIDATION_SINCE) return null;
    const req = ep.events.filter((e) => /VALIDATION/.test(upper(e)) && /REQUEST/.test(upper(e)));
    const asked = req.filter((e) => statesIn(e, ["MD"]).length).at(-1);
    const paid = ep.validation.includes("MD");
    const reported = nationalStatus(fam, ep.doc, cc, ep.granted).state !== "no-report" || fam.members.some((m) => m.publication.country === "MD" && /^T/.test(m.publication.kind ?? ""));
    if (!asked && !reported && !paid)
      return { ...base, ...empty("none", "Karşılık bulunamadı", EP_ROUTE, ["EP başvurusu Moldova'yı yalnızca validasyon talebiyle kapsayabilir; EPO verisinde Moldova için validasyon talebi görünmüyor."]) };
  } else if (ep.filed < since) return null;

  if (!ep.granted) {
    if (ep.tone === "unknown") return { ...base, label: "EP durumu alınamadı", notes: ["EP Register durumu okunamadı."] };
    // Granted by the Register, the B publication not yet in the family data.
    if (ep.tone === "live") return { ...base, label: "Teyit edilmedi", notes: ["EP yeni tescil edildi; ulusal bildirimler henüz EPO verisinde yok."] };
    return { ...base, state: "pending", label: ep.label, notes: [`EP tescil edilirse ${name} için validasyon yapılabilir. Süre: EP başvuru tarihi + 20 yıl.`] };
  }
  if (base.expires && base.expires < today) return { ...base, state: "ended", label: "Süresi doldu", endedOn: base.expires, expires: null };

  // SPC applications count as granted. An office's own SPC publication (kind I) is evidence too.
  const spcs = spcEvents(fam);
  const spc = grantedSpcs(spcs.filter((e) => e.publication.startsWith(`EP${ep.doc}`))).find((s) => s.country === cc);
  const published = fam.members.some((m) => m.publication.country === cc && isSpcPublication(m.publication) && relationOf(m, ep.members) === "direct");
  if (spc ? spc.state !== "ended" : published) {
    const first = firstAuthorisation(spcs.filter((e) => e.country === cc)) ?? firstAuthorisation(spcs);
    const end = spc?.expires ?? (first ? spcEnd(ep.filed, first) : null);
    base.spc = end ? `SPC: ${end.slice(5, 7)}.${end.slice(0, 4)}` : "SPC";
  }

  // The event normally lists the states; without a list the date of registration decides.
  const up = ep.unitary;
  const covered = !!up && (up.states.length ? up.states.includes(cc) : !!UP_SINCE[cc] && !!up.registeredOn && up.registeredOn >= UP_SINCE[cc]);
  if (up && covered && up.endedOn)
    return { ...base, state: "ended", label: "Düştü", route: "Üniter patent (UP)", endedOn: up.endedOn, expires: null };
  if (up && covered)
    return { ...base, state: "in-force", label: "Yürürlükte", route: "Üniter patent (UP)", notes: [`Üniter etki ${d(up.registeredOn)} tarihinde tescil edildi ve ${name} ülkesini kapsıyor. Yıllık ücretler EPO'ya merkezi olarak ödenir.`] };

  const st = nationalStatus(fam, ep.doc, cc, ep.granted);
  const docs = fam.members.filter((m) => m.publication.country === cc && /^T/.test(m.publication.kind ?? "") && relationOf(m, ep.members) === "direct");
  if (docs.length) base.numbers = [...base.numbers, ...docs.map((m) => ({ number: pubNo(m), date: m.publication.date }))];
  if (st.state === "lapsed")
    return st.neverValidated && !docs.length
      ? { ...base, state: "ended", label: NEVER_VALIDATED, endedOn: st.date, expires: null, notes: ["Çeviri sunulmadığı veya ücret ödenmediği için EP bu ülkede hüküm doğurmamış."] }
      : { ...base, state: "ended", label: "Düştü", endedOn: st.date, expires: null, notes: ["Ulusal ofis, patentin düştüğünü EPO'ya bildirmiş."] };
  if (st.state === "in-force")
    return { ...base, state: "in-force", label: "Yürürlükte", fee: { date: st.date, year: st.feeYear }, notes: ["Ulusal ofis, yıllık ücretin ödendiğini EPO'ya bildirmiş."] };
  if (docs.length) return { ...base, state: "granted", label: "Tescilli", notes: ["EP'nin ulusal çevirisi yayımlanmış. Yıllık ücret veya düşme kaydı EPO verisinde yok."] };
  const recent = addMonths(ep.granted, 18) > today;
  return {
    ...base,
    state: "unconfirmed",
    label: "Teyit edilmedi",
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
  register: { code: LegalStatusCode; epoText: string | null; title: string | null; applicant: string | null; validation?: string[] } | null;
  biblio: { title: string | null; applicant: string | null } | null;
  /** Other EP members of the family with their Register reading (null: not read). */
  familyEps?: { doc: string; register: { code: LegalStatusCode; validation?: string[] } | null }[];
  /** Canadian patent number → expiry in the Health Canada Patent Register. */
  hcListed?: Map<string, { expires: string | null; brands: string[] }>;
  inpi?: PatentReport["inpi"];
  today: ISODate;
}

function epBasis(fam: PatentFamily, doc: string, register: { code: LegalStatusCode; validation?: string[] } | null): EpBasis {
  const members = fam.members.filter((m) => m.publication.country === "EP" && m.publication.docNumber === doc);
  const seen = new Set<string>();
  const events = members
    .flatMap((m) => m.legal)
    .filter((e) => {
      const k = `${e.code}|${e.date}|${e.text.join(" ")}`;
      return seen.has(k) ? false : (seen.add(k), true);
    })
    .sort((a, b) => compareIso(a.date, b.date));
  const grant = members.filter((m) => /^B/.test(m.publication.kind ?? "")).sort((a, b) => compareIso(a.publication.date, b.publication.date));
  const filed = termReference(members, "EP").date;
  // An appeal before the grant is one against the Examining Division: the application is still pending.
  const code = register?.code === "APPEAL_PENDING" && !grant.length ? "UNDER_EXAMINATION" : register?.code;
  const st = code ? EP_LABEL[code] : undefined;
  return {
    doc,
    number: `EP${doc}${grant.at(-1)?.publication.kind ?? members.at(-1)?.publication.kind ?? ""}`,
    members,
    events,
    filed,
    granted: grant[0]?.publication.date ?? null,
    term: filed ? addMonths(filed, 240) : null,
    tone: st?.tone ?? (grant.length ? "live" : "unknown"),
    label: st?.label ?? (grant.length ? "Tescilli" : "Durumu okunamadı"),
    unitary: unitaryOf(events),
    validation: register?.validation ?? [],
  };
}

/**
 * Which EP of the family a member goes with: its counterpart, a divisional of it, or — for a separate
 * national filing — the same priority. Terms differ within an INPADOC family because each filing has its own.
 */
function originOf(fam: PatentFamily, members: FamilyMember[]): string | null {
  const own = new Set(members.map((m) => `${m.publication.country}${m.publication.docNumber}`));
  const docs = [...new Set(fam.members.filter((m) => m.publication.country === "EP" && m.publication.docNumber).map((m) => m.publication.docNumber!))]
    .filter((doc) => !own.has(`EP${doc}`))
    .map((doc) => ({ doc, eps: fam.members.filter((m) => m.publication.country === "EP" && m.publication.docNumber === doc) }));
  const claimed = members.flatMap((m) => m.priorities);
  const claims = (eps: FamilyMember[]) => claimed.some((p) => p.country === "EP" && eps.some((e) => e.application?.docNumber === p.docNumber));
  if (members.every((m) => m.publication.country === "EP")) {
    const parent = docs.find((x) => claims(x.eps));
    if (parent) return `EP${parent.doc} bölünmüş başvurusu`;
  }
  // A divisional EP has the same priorities as its parent: the parent is named.
  const parents = docs.filter((x) => !x.eps.some((e) => e.priorities.some((p) => p.country === "EP")));
  const direct = [...parents, ...docs].find((x) => members.some((m) => relationOf(m, x.eps) === "direct"));
  if (direct) return `EP${direct.doc} karşılığı`;
  const shared = parents.find((x) => x.eps.some((e) => e.priorities.some((p) => p.docNumber && claimed.some((q) => q.country === p.country && q.docNumber === p.docNumber))));
  return shared ? `EP${shared.doc} ile ortak rüçhan` : null;
}

/** The EP publication number (digits) behind the EP-based rights: the EP itself, or the WO's regional phase. */
export function epDocOf(family: PatentFamily, anchor: { country: string; docNumber: string }): string | null {
  if (anchor.country === "EP") return anchor.docNumber;
  const own = family.members.filter((m) => m.publication.country === anchor.country && m.publication.docNumber === anchor.docNumber);
  return family.members.find((m) => m.publication.country === "EP" && relationOf(m, own) === "direct")?.publication.docNumber ?? null;
}

export function buildPatentReport(x: ReportInput): PatentReport {
  const { anchor, today } = x;
  const own = x.family.members.filter((m) => m.publication.country === anchor.country && m.publication.docNumber === anchor.docNumber);
  const woPhase = anchor.country === "WO" ? own : x.family.members.filter((m) => m.publication.country === "WO" && relationOf(m, own) === "direct");
  // National phases WIPO reported for offices without a document in the family.
  const fam = withReportedPhases(x.family, woPhase, ["CA", ...Object.keys(CENTRAL_AMERICA), ...Object.keys(EASTERN_EUROPE), "EA"], (m) => relationOf(m, own) === "direct");
  const priorities = own.flatMap((m) => m.priorities).filter((p) => p.date).map((p) => ({ date: p.date!, wo: p.country === "WO" }));
  const filed = termReference(own, anchor.country).date;
  const priority = priorities.filter((p) => !p.wo).map((p) => p.date).sort()[0] ?? priorities.map((p) => p.date).sort()[0] ?? filed;
  const woMember = woPhase[0];
  const wo = woMember && priority ? { number: `WO${woMember.publication.docNumber}`, priority, filed: woMember.application?.date ?? null } : null;

  const epDoc = epDocOf(fam, anchor);
  const ep = epDoc ? epBasis(fam, epDoc, x.register) : null;
  const others = (x.familyEps ?? []).map((f) => ({ doc: f.doc, basis: f.register ? epBasis(fam, f.doc, f.register) : null }));

  const national = (["canada", "latin", "east"] as const).flatMap((r) => {
    const b = buildLatinResult(fam, x.input, anchor, new Date(`${today}T00:00:00Z`), r);
    return [...b.direct, ...b.related];
  });
  // National publications of the EP itself (translations, kind T): evidence of validation, not applications.
  // SPC publications (kind I) belong to the EP line of their country.
  const apps = national.filter((a) => !a.publications.every((p) => /^T/.test(p.kind ?? "") || isSpcPublication({ country: a.country, kind: p.kind })));

  const origin = (a: LatinApplication) =>
    a.relation === "direct" ? null : originOf(fam, fam.members.filter((m) => a.publications.some((p) => p.number === pubNo(m))));

  const one = (cc: string, name: string, group: CountryReport["group"]): CountryReport => {
    const lines: RightLine[] = [];
    const related: RightLine[] = [];
    for (const a of apps.filter((q) => q.country === cc)) {
      const line = { ...nationalLine(a, "Ulusal", today), origin: origin(a) };
      if (cc === "CA")
        for (const p of a.publications) {
          const hc = x.hcListed?.get(p.number.replace(/\D/g, "").slice(0, 7));
          if (hc && !line.notes.some((n) => n.startsWith("Health Canada"))) line.notes.push(`Health Canada Patent Register'da listeli${hc.brands.length ? `: ${hc.brands.join(", ")}` : ""}${hc.expires ? ` (bitiş ${d(hc.expires)})` : ""}.`);
        }
      (a.relation === "direct" ? lines : related).push(line);
    }
    if (EAPC_TARGETS.includes(cc)) for (const a of apps.filter((q) => q.country === "EA")) (a.relation === "direct" ? lines : related).push({ ...eurasianLine(a, cc, name, today), origin: origin(a) });
    if (EPC_SINCE[cc] && ep) {
      const l = epLine(fam, ep, cc, name, today);
      if (l && !(l.state === "none" && lines.length)) lines.push(l);
    }
    if (EPC_SINCE[cc])
      for (const o of others) {
        const l = o.basis && o.basis.tone !== "unknown" ? epLine(fam, o.basis, cc, name, today) : null;
        if (l && l.state !== "none") related.push({ ...l, origin: originOf(fam, o.basis!.members) });
      }
    if (!lines.length) lines.push(missingLine(cc, name, wo, today, !!EPC_SINCE[cc] && cc !== "MD"));
    const rank = (l: RightLine) => ORDER.indexOf(l.state);
    return { code: cc, name, group, lines: lines.sort((a, b) => rank(a) - rank(b)), related: related.sort((a, b) => rank(a) - rank(b)) };
  };
  const list = (codes: string[], group: CountryReport["group"]) => codes.map((cc) => one(cc, COUNTRY_TR[cc] ?? cc, group));

  const limit = wo ? { first: addMonths(wo.priority, 30), last: addMonths(wo.priority, 31) } : null;
  return {
    input: x.input,
    note: x.note ?? describeTitle(x.register?.title ?? x.biblio?.title ?? null),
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
      : { label: woPhase.some((m) => m.legal.some((e) => /NON-ENTRY IN(TO)? (THE )?EUROPEAN PHASE/i.test(e.description ?? ""))) ? "EP'ye girilmedi" : "EP girişi bulunamadı", tone: "unknown", detail: null },
    pctNote: !limit
      ? null
      : limit.last >= today
        ? `PCT ulusal aşama süreleri ${d(limit.first)} – ${d(limit.last)} tarihlerinde doluyor; yeni girişler olabilir.`
        : addMonths(limit.last, 18) > today
          ? `PCT ulusal aşama süreleri ${d(limit.first)} – ${d(limit.last)} tarihlerinde doldu; son girişler henüz yayımlanmamış olabilir.`
          : null,
    countries: [...list(["CA"], "CA"), ...list(["BR"], "BR"), ...list(Object.keys(CENTRAL_AMERICA), "CAM"), ...list(Object.keys(EASTERN_EUROPE), "EEU")],
    remarks: apps.filter((a) => a.country === "BR" && a.relation === "direct").map(brazilRemark).filter((r): r is string => !!r),
    inpi: x.inpi ?? null,
    error: null,
  };
}

export interface Row {
  countries: string[];
  number: string;
  /** A member of the INPADOC family that is not the same filing. */
  family: boolean;
  /** Family members: the EP they go with. */
  origin: string | null;
  status: string;
  state: RightState;
  /** End of term for live rights, date of the end for ended ones. */
  date: string;
}

const GROUPS: CountryReport["group"][] = ["CA", "BR", "CAM", "EEU"];

/** Lines worth showing: not a missing member, not an EP never validated there, not a state of an EP that itself ended. */
const shown = (l: RightLine) =>
  l.state !== "none" && l.state !== "window" && l.label !== NEVER_VALIDATED && !(l.state === "ended" && l.route === EP_ROUTE && !l.endedOn);
const lineDate = (l: RightLine) => {
  const x = l.state === "ended" ? l.endedOn : l.expires;
  return x ? d(x) : "—";
};

/**
 * The rows of one patent: INPADOC family members counted together with the direct counterparts,
 * countries with the same right, status and date in one row. Within a country group the patent's
 * own counterparts come first.
 */
export function reportRows(p: PatentReport): Row[] {
  const rows = new Map<string, Row & { group: number }>();
  for (const c of p.countries)
    for (const [l, family] of [...c.lines.filter(shown).map((l) => [l, false] as const), ...c.related.filter(shown).map((l) => [l, true] as const)]) {
      const own = l.numbers.filter((n) => !n.number.startsWith("EP"));
      const grant = own.filter((n) => /[BC]\d?$/.test(n.number)).at(-1) ?? own.at(-1);
      const ep = l.numbers.filter((n) => n.number.startsWith("EP")).at(-1);
      const number = [ep?.number, grant?.number].filter(Boolean).join(" / ");
      const date = `${lineDate(l)}${l.spc && l.state !== "ended" ? `\n${l.spc}` : ""}`;
      const key = [number, family, l.label, l.state, date].join("|");
      const row = rows.get(key);
      if (row) row.countries.push(c.name);
      else rows.set(key, { group: GROUPS.indexOf(c.group), countries: [c.name], number, family, origin: family ? (l.origin ?? null) : null, status: l.label, state: l.state, date });
    }
  return [...rows.values()].sort((a, b) => a.group - b.group || Number(a.family) - Number(b.family));
}

export interface Cell {
  status: string;
  state: RightState;
  date: string;
  /** "SPC: 04.2036" when a certificate is granted or applied for. */
  spc: string | null;
  /** The cell is an INPADOC family member, not the patent's own counterpart. */
  family: boolean;
  /** Next to the patent's own counterpart there is also a live INPADOC family member. */
  alsoFamily: boolean;
  /** A family cell where the patent's own counterpart existed and ended (refused, annulled, lapsed …). */
  ended?: { status: string; date: string } | null;
}

/**
 * All countries against all patents: the patent's own counterpart, or — when there is none in
 * force or pending — a live INPADOC family member, with how the own counterpart ended when there
 * was one. Null: no counterpart found.
 */
export function overview(patents: PatentReport[]): { country: string; cells: (Cell | null)[] }[] {
  const ref = patents.find((p) => p.countries.length)?.countries ?? [];
  return ref.map((c) => ({
    country: c.name,
    cells: patents.map((p) => {
      const at = p.countries.find((k) => k.code === c.code);
      const own = at?.lines.filter(shown)[0];
      const family = at?.related.filter(shown) ?? [];
      const rel = family.find((k) => k.state !== "ended") ?? family[0];
      const useFamily = !!rel && (!own || (own.state === "ended" && rel.state !== "ended"));
      const l = useFamily ? rel : own;
      // Several family members with the same status: all their dates, as each is a filing of its own.
      const dates = l && useFamily ? [...new Set(family.filter((k) => k.label === l.label).map(lineDate))].slice(0, 3).join(" · ") : l ? lineDate(l) : "";
      return l ? { status: l.label, state: l.state, date: dates, spc: l.state === "ended" ? null : l.spc, family: useFamily, alsoFamily: !useFamily && !!rel && rel.state !== "ended", ended: useFamily && own ? { status: own.label, date: lineDate(own) } : null } : null;
    }),
  }));
}

/**
 * What the patent is about, in a few words, from its official English title — for patents the
 * requester gave no text for: "Combination for use in treating allergic rhinitis in pediatric
 * subjects". A title that fits no pattern is returned as it is (sentence case).
 */
export function describeTitle(title: string | null): string | null {
  if (!title?.trim()) return null;
  const t = title.replace(/\s+/g, " ").trim();
  const plain = t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t;
  const has = (re: RegExp) => re.test(t);
  const target = /\btreat(?:ment of|ing)\s+(.+?)(?=\s+(?:using|with|by|comprising|containing|and methods?)\b|[,;.]|$)/i.exec(plain)?.[1]?.toLowerCase();
  const treating = target ? ` for use in treating ${target}` : "";
  const composition = has(/\b(composition|formulation|dosage form|suspension|solution|tablet|capsule|spray)s?\b/i);
  if (has(/\b(device|dispens\w+|inhaler|applicator|pump)s?\b/i)) return `${composition ? "Device and formulation" : "Device"}${treating}`;
  if (has(/\b(process(es)?|synthesis|manufactur\w+)\b|\bpreparation of\b|\bmethods? (of|for) (preparing|making|producing)\b/i)) return `Process: ${plain}`;
  if (has(/\b(crystal\w*|polymorph\w*|solvates?|co-?crystals?)\b/i)) return `Polymorph: ${plain}`;
  if (target && has(/\bcombinations?\b/i)) return `Combination${treating}`;
  if (composition) return `Formulation${treating}`;
  if (target) return `Treatment of ${target}`;
  return plain;
}
