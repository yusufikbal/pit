/**
 * Brazilian patents as INPI's own gazette (Revista da Propriedade Industrial, section VI) states them.
 *
 * Two sources carry the same dispatches: PIT's index of the gazette (scripts/inpi-gazette.py) and the
 * INPADOC events, whose descriptions name the gazette chapter ("[CHAPTER 9.2.1 PATENT GAZETTE]").
 * Both are read by INPI's dispatch code, so one set of rules covers them.
 *
 * What the rules have to respect, all seen in real records:
 *  - INPI often annuls a published dispatch ("Anulada a publicação código 16.1 na RPI nº 2845"): the
 *    annulled dispatch no longer counts and the status before it applies again;
 *  - an application archived (8.6) or a patent lapsed (21.6) for an unpaid fee can be restored
 *    (8.7, 24.4) until the archiving or lapse is confirmed as final (8.11, 24.10);
 *  - an appeal keeps a refused application alive until it is decided (100.x allowed, 111 dismissed);
 *  - "10 years from grant" (LPI art. 40, sole paragraph) is void since ADI 5529 (12.05.2021), for
 *    pharmaceutical patents retroactively: the term is 20 years from filing (utility model: 15).
 */
import { addMonths, compareIso, formatDate, parseEpoDate } from "../dates";
import type { DocRef, FamilyMember, LegalEvent, NationalRecord, PatentFamily } from "../epo/familyParser";
import { pctOf } from "../epo/phases";
import type { LatinFlag, LatinStatus, LatinStatusCode, LatinTone } from "../latin/buildLatin";
import type { ISODate } from "../types";

/** One application in the index; events are [gazette issue, dispatch code, INPI's text?]. */
export interface InpiRecord {
  /** Filing date (PCT: international filing date; divisional: the parent's). */
  f?: ISODate;
  /** PCT publication, e.g. "2015049665". */
  w?: string;
  /** Parent of a divisional, and the divisionals of a parent. */
  p?: string;
  d?: string[];
  t?: string;
  h?: string;
  x?: string[];
  e: [number, string, string?][];
}

export interface InpiMeta {
  last: number;
  lastDate: ISODate;
  first: number;
  applications: number;
  issues: Record<string, ISODate>;
}

/** What the index holds for one family. */
export interface InpiData {
  meta: InpiMeta;
  records: Map<string, InpiRecord>;
  /** WO number (as in the index) → Brazilian applications. */
  byWo: Map<string, string[]>;
}

/** "112015018251", "PI0014722", "0014722", "BR 11 2015 018251-8" → BR112015018251 / BRPI0014722. */
export function brKey(raw: string | null | undefined): string | null {
  const s = (raw ?? "").toUpperCase().replace(/-\d\b/, "").replace(/[^A-Z0-9]/g, "").replace(/^BR/, "");
  const now = /^([12]\d(?:19|20)\d{2}\d{6})/.exec(s);
  if (now) return `BR${now[1]}`;
  const old = /^(PI|MU|C[1-9])?(\d{7})\d?(?!\d)/.exec(s);
  return old ? `BR${old[1] ?? "PI"}${old[2]}` : null;
}

/** The Brazilian application a family member belongs to. */
export const brOf = (m: FamilyMember) => (m.publication.country === "BR" ? (brKey(m.publication.docNumber) ?? brKey(m.application?.docNumber)) : null);

/** "2015049665" for WO2015049665; "2001042246" for WO0142246. */
export function woKey(docNumber: string | null | undefined): string | null {
  const s = (docNumber ?? "").replace(/\D/g, "");
  if (/^(19|20)\d{8}$/.test(s)) return s;
  const m = /^(\d{2})(\d{5,6})$/.exec(s);
  return m ? `${Number(m[1]) >= 78 ? "19" : "20"}${m[1]}${m[2].padStart(6, "0")}` : null;
}

// ── Dispatches ───────────────────────────────────────────────────────────────

/** INPADOC codes without the gazette chapter in their description. */
const EPO_CODE: Record<string, string> = {
  B15K: "15.11", B15N: "15.14", B15V: "15.22", B15W: "15.23", B16D: "16.4", B17A: "17.1", B19A: "19.1", B21F: "21.6", B22O: "22.15", B24J: "24.10", B350: "15.35", B65X: "28.10", B65Y: "28.30",
};

/** INPI's dispatch code of an event from either source; null when it is not a dispatch PIT can name. */
export function inpiCode(e: Pick<LegalEvent, "code" | "description">): string | null {
  const code = e.code.trim().toUpperCase();
  if (code.startsWith("RPI ")) return code.slice(4);
  const chapter = /CHAPTER\s+(\d[\d.]*\d)/i.exec(e.description ?? "")?.[1];
  if (chapter) return chapter;
  if (EPO_CODE[code]) return EPO_CODE[code];
  const m = /^B(\d{2})([A-E])$/.exec(code);
  return m ? `${Number(m[1])}.${m[2].charCodeAt(0) - 64}` : null;
}

/** What INPI's dispatches mean, in English (INPI's own titles, shortened). */
const TITLE: Record<string, string> = {
  "1.1": "PCT application: request to enter the national phase received", "1.2": "PCT application withdrawn in Brazil", "1.3": "PCT application admitted to the national phase", "1.5": "Formal requirement",
  "1.4": "Right to enter the national phase restored", "1.4.1": "Restoration of the right to enter the national phase refused",
  "2.1": "Application filed", "2.4": "Divisional application filed", "2.10": "Application received", "3.1": "Application published", "3.2": "Application published early", "4.3": "Application taken out of the archive",
  "6.1": "Technical requirement (examination)", "6.21": "Preliminary requirement (examination)", "6.22": "Preliminary requirement (examination)", "6.23": "Preliminary requirement (examination)",
  "7.1": "Technical opinion issued (examination)", "7.4": "Sent to ANVISA (LPI art. 229-C)", "7.5": "ANVISA prior consent given", "7.6": "ANVISA prior consent refused", "7.7": "ANVISA consent not needed",
  "8.5": "Annual fee: supplement requested", "8.6": "Application archived: annual fee not paid", "8.7": "Application restored", "8.8": "Dispatch annulled", "8.11": "Archiving confirmed: annual fee not paid",
  "9.1": "Allowed (intention to grant)", "9.1.3": "Allowance published again", "9.1.4": "Allowance corrected", "9.2": "Refused", "9.2.1": "Refusal annulled", "9.2.2": "Refusal publication annulled", "9.2.3": "Refusal published again", "9.2.4": "Refusal confirmed: no appeal filed",
  "10.1": "Withdrawn by the applicant", "10.9": "Withdrawn by the applicant",
  "11.1": "Archived: examination not requested", "11.1.1": "Archived for good: examination not requested", "11.2": "Archived: no reply to the examiner", "11.4": "Archived: grant fee not paid", "11.5": "Archived: documents not filed", "11.6": "Archived: no power of attorney", "11.11": "Archived: replaced by a later application (internal priority)", "11.12": "Divisional archived (LPI art. 26)", "11.14": "Archiving annulled", "11.20": "Archiving confirmed", "11.21": "Archived: replaced by a later PCT application",
  "12.2": "Appeal against the refusal filed", "12.3": "Appeal against the archiving filed", "12.6": "Other appeal filed",
  "15.14": "Court decision notified", "15.21": "Number annulled: filing not accepted", "15.23": "Application under court action (sub judice)", "15.50": "Divisional application filed from this application",
  "16.1": "Patent granted", "16.2": "Grant publication annulled", "16.3": "Grant publication corrected", "16.4": "Grant annulled",
  "17.1": "Administrative nullity requested", "19.1": "Court decision notified", "22.15": "Patent under court action (sub judice)",
  "21.1": "Patent expired: end of term", "21.2": "Patent surrendered", "21.6": "Patent lapsed: annual fee not paid", "21.8": "Lapse annulled", "24.4": "Patent restored", "24.5": "Dispatch annulled", "24.6": "Publication annulled", "24.10": "Lapse confirmed: annual fee not paid", "28.30": "Priority examination granted",
  "100": "Appeal allowed: application to be granted", "100.1": "Appeal allowed: application to be granted", "100.2": "Appeal allowed: refusal annulled, examination continues", "102": "Appeal allowed: taken out of the archive", "104": "Appeal allowed: decision reversed", "111": "Appeal dismissed: refusal maintained", "112": "Appeal dismissed: archiving maintained", "115": "Appeal dismissed: decision maintained",
  "120": "Appeal: technical opinion issued", "121": "Appeal: requirement issued", "130": "Appeal moot", "131": "Appeal not admitted", "134": "Appeal withdrawn",
  "200": "Administrative nullity: patent declared null", "201": "Administrative nullity dismissed: patent maintained", "204": "Administrative nullity: patent maintained in part", "205": "Administrative nullity: parties invited to comment", "210": "Administrative nullity not admitted", "212": "Administrative nullity moot",
};
const CHAPTER: Record<string, string> = { "1": "PCT national phase", "2": "Filing", "3": "Publication", "6": "Examination", "7": "Examination", "8": "Annual fees of the application", "9": "Decision", "10": "Withdrawal", "11": "Archiving", "12": "Appeal", "15": "Application record", "16": "Grant", "17": "Administrative nullity", "18": "Caducity", "19": "Court decision", "21": "End of the patent", "22": "Patent record", "24": "Annual fees of the patent" };

export const inpiTitle = (code: string) => TITLE[code] ?? CHAPTER[code.split(".")[0]] ?? "INPI dispatch";

const textOf = (e: LegalEvent) => e.text.join(" ").toUpperCase();

/** Appeal and nullity decisions printed without their number are recognised by INPI's wording. */
function normalCode(code: string, text: string): string {
  if (code === "PR-REC") {
    if (/NEGADO (O )?PROVIMENTO|NEGO(-LHE)? PROVIMENTO/.test(text)) return /INDEFERIMENTO/.test(text) ? "111" : /ARQUIVAMENTO/.test(text) ? "112" : "115";
    if (/CONHECIDO E PROVIDO|DADO PROVIMENTO|DOU PROVIMENTO/.test(text)) return /DEFERIDO O PEDIDO/.test(text) ? "100" : /RETORNO|CONTINUA|PROSSEGUI/.test(text) ? "100.2" : "104";
  }
  if (code === "PR-NUL") {
    if (/NEGADO (O )?PROVIMENTO|NEGO(-LHE)? PROVIMENTO|MANTIDA A CONCESS|MANTENHO A CONCESS/.test(text)) return "201";
    if (/DECLARADA A NULIDADE|DECLARO NUL/.test(text)) return "200";
  }
  return code;
}

type State = { code: LatinStatusCode; label: string };
const EXAM: State = { code: "examination", label: "Under examination" };
const ALLOWED: State = { code: "grant-intended", label: "Allowed — grant pending" };
const GRANTED: State = { code: "granted", label: "Granted" };

/** Dispatches that set the status by themselves. */
const STATE: Record<string, State> = {
  "1.2": { code: "withdrawn", label: "Withdrawn (PCT national phase)" },
  "1.4.1": { code: "withdrawn", label: "National phase entry refused" },
  "8.6": { code: "withdrawn", label: "Archived — fee not paid" },
  "8.10": { code: "withdrawn", label: "Archived — fee not paid" },
  "8.11": { code: "withdrawn", label: "Archived for good — fee not paid" },
  "9.1": ALLOWED, "9.1.3": ALLOWED, "100": ALLOWED, "100.1": ALLOWED,
  "9.2": { code: "refused", label: "Refused" }, "9.2.3": { code: "refused", label: "Refused" }, "9.2.4": { code: "refused", label: "Refused (final)" },
  "10.1": { code: "withdrawn", label: "Withdrawn by the applicant" }, "10.9": { code: "withdrawn", label: "Withdrawn by the applicant" },
  "11.1": { code: "withdrawn", label: "Archived — examination not requested" }, "11.1.1": { code: "withdrawn", label: "Archived for good — examination not requested" },
  "11.2": { code: "withdrawn", label: "Archived — no reply to the examiner" }, "11.4": { code: "withdrawn", label: "Archived — grant fee not paid" },
  "15.15": { code: "withdrawn", label: "National phase entry not processed" }, "15.21": { code: "withdrawn", label: "Filing not accepted" },
  "16.1": GRANTED,
  "200": { code: "grant-cancelled", label: "Annulled by INPI (nullity)" },
  "21.1": { code: "lapsed", label: "Expired" }, "21.2": { code: "lapsed", label: "Surrendered" },
  "21.6": { code: "lapsed", label: "Lapsed — fee not paid" }, "24.10": { code: "lapsed", label: "Lapsed for good — fee not paid" },
};
const ARCHIVED: State = { code: "withdrawn", label: "Archived" };
const isArchiving = (c: string) => /^11\.(5|6|11|12|15|17|20|21|34)$/.test(c);

/** Dispatches that annul an earlier one. */
const ANNULS = new Set(["1.1.2", "1.2.1", "1.2.3", "1.3.2", "1.3.4", "1.4.2", "1.4.4", "1.5.1", "2.6", "3.7", "4.3.1", "6.9", "7.2", "8.8", "8.9", "9.1.1", "9.1.2", "9.2.1", "9.2.2", "9.2.4.1", "10.6", "10.7", "11.13", "11.14", "12.7", "15.30", "15.31", "15.32", "16.2", "16.4", "19.2", "21.8", "21.9", "22.20", "22.21", "24.5", "24.6", "132", "135", "213", "220"]);
/** Dispatches that show a live application without deciding anything. */
const ALIVE = /^(1\.(1|3|4|5)|2\.(1|4|10)|3\.(1|2)|6\.\d+|7\.[1-7]|8\.5|15\.50|28\.30)$/;

interface Step {
  code: string;
  event: LegalEvent;
  state: State;
  issue: number | null;
}

const issueOf = (e: LegalEvent) => Number(/\bRPI (\d{4})\b/.exec(e.influence ?? "")?.[1]) || null;

/** Status, end date and flags from the dispatches of one application, in the order INPI published them. */
export function readDispatches(events: LegalEvent[]): { status: LatinStatus | null; endedOn: ISODate | null; flags: LatinFlag[] } {
  const sorted = [...events].sort((a, b) => compareIso(a.date, b.date));
  let steps: Step[] = [];
  let endedOn: ISODate | null = null;
  const nullity: { date: ISODate | null; label: string; detail: string | null; open: boolean }[] = [];
  const court: LatinFlag[] = [];

  const drop = (re: RegExp) => {
    const n = steps.length;
    steps = steps.filter((s) => !re.test(s.code));
    return n !== steps.length;
  };
  const push = (code: string, event: LegalEvent, state: State) => steps.push({ code, event, state, issue: issueOf(event) });

  for (const e of sorted) {
    const raw = inpiCode(e);
    if (!raw) continue;
    const text = textOf(e);
    const code = normalCode(raw, text);

    // "Concessão anulada … conforme determinação judicial": a court declared the patent null.
    if (code === "16.4" && /JUDICIAL|SENTEN[ÇC]A/.test(text)) {
      push(code, e, { code: "grant-cancelled", label: "Annulled (court decision)" });
      continue;
    }
    if (ANNULS.has(code)) {
      // The text names the annulled dispatch and its issue; without it, the last one of the same chapter.
      const named = /C[OÓ]DIGO\s*:?\s*(\d[\d.]*\d|\d+)/.exec(text)?.[1] ?? /DESPACHO\s+(\d[\d.]*\d)/.exec(text)?.[1];
      const issue = Number(/RPI\s*(?:N\S*\s*)?(\d{4})/.exec(text)?.[1]) || null;
      const chapter = code.split(".")[0];
      const earlier = (s: Step) => compareIso(s.event.date, e.date) < 0;
      let at = named && issue ? steps.findLastIndex((s) => s.code === named && s.issue === issue) : -1;
      if (at < 0 && named) at = steps.findLastIndex((s) => s.code === named && earlier(s));
      if (at < 0 && !named) at = steps.findLastIndex((s) => earlier(s) && (s.code.split(".")[0] === chapter || (chapter === "24" && s.code.startsWith("21."))) && s.state !== EXAM);
      if (at >= 0) steps.splice(at, 1);
      continue;
    }
    // Restored after an unpaid fee, or taken out of the archive: the status before it applies again.
    if (code === "8.7" || code === "4.3" || code === "24.4" || code === "11.34.1") {
      drop(code === "8.7" ? /^8\.(6|10|11)$/ : code === "24.4" ? /^(21\.6|24\.10|21\.2)$/ : /^11\./);
      if (!steps.length) push(code, e, code === "24.4" ? GRANTED : EXAM);
      continue;
    }
    if (code === "100.2" || code === "102" || code === "104") {
      drop(/^(9\.2|11\.|8\.(6|10|11)|12\.[23]|111$|112$|115$)/);
      push(code, e, (code !== "100.2" && steps.findLast((s) => s.state !== EXAM)?.state) || EXAM);
      continue;
    }
    if (code === "100" || code === "100.1") drop(/^(9\.2|12\.[23]|111$)/);
    if (code === "12.2" || code === "12.3") {
      push(code, e, { code: "refusal-appealed", label: code === "12.2" ? "Refused — appeal pending" : "Archived — appeal pending" });
      continue;
    }
    if (/^(111|112|115|130|131|134)$/.test(code)) {
      const open = steps.findLastIndex((s) => s.state.code === "refusal-appealed");
      if (open < 0 && !/^11[12]$/.test(code)) continue;
      const archived = open >= 0 ? steps[open].code === "12.3" : code === "112";
      if (open >= 0) steps.splice(open, 1);
      push(code, e, archived ? { code: "withdrawn", label: "Archived (appeal dismissed)" } : { code: "refused", label: "Refused (appeal dismissed)" });
      continue;
    }
    if (code === "17.1") {
      const who = /(?:REQUERENTE(?: DA NULIDADE)?\s*:?\s*)(.+?)(?:\s+-\s+(?:PETI|\d)|,\s*DE\s+\d|$)/.exec(text)?.[1]?.trim();
      nullity.push({ date: e.date, label: "Administrative nullity requested", detail: who ? `Requested by ${who}` : null, open: true });
      continue;
    }
    if (/^(201|204|210|212)$/.test(code)) {
      nullity.forEach((n) => (n.open = false));
      nullity.push({ date: e.date, label: code === "204" ? "Administrative nullity: patent maintained in part" : code === "201" ? "Administrative nullity dismissed: patent maintained" : "Administrative nullity closed without a decision on the patent", detail: null, open: false });
      continue;
    }
    if (/^(19\.1|15\.14|15\.23|22\.15)$/.test(code)) {
      const author = /AUTOR(?:A|ES)?(?:\(?[AES/]*\)?)?\s*:\s*(.+?)(?:\s*@|\s+R[ÉE]US?\b|\s+R[ÉE]\s*:|\s+DECIS|$)/.exec(text)?.[1]?.trim();
      court.push({ kind: "litigation", label: "Court action recorded", date: e.date, detail: [author ? `Claimant: ${author.slice(0, 90)}` : null, e.text.join(" ").slice(0, 260)].filter(Boolean).join(" · ") || undefined });
      continue;
    }
    const state = STATE[code] ?? (isArchiving(code) ? ARCHIVED : null);
    if (state) {
      // The nullity request succeeded: the status says so, the request is no longer pending.
      if (code === "200") nullity.length = 0;
      if (code === "21.1") endedOn = parseEpoDate(/EXTINTA EM\s+(\d{2})\/(\d{2})\/(\d{4})/.exec(text)?.slice(1).reverse().join("-")) ?? e.date;
      push(code, e, state);
    } else if (ALIVE.test(code) && !steps.some((s) => s.state !== EXAM)) push(code, e, EXAM);
  }

  const last = steps.at(-1);
  const flags: LatinFlag[] = [];
  const n = nullity.at(-1);
  if (n) flags.push({ kind: "nullity", label: n.label, date: n.date, detail: n.detail ?? undefined, resolved: !n.open || undefined });
  const c = court.at(-1);
  if (c) flags.push(court.length > 1 ? { ...c, label: `Court action recorded (${court.length} notices)` } : c);
  if (!last) return { status: null, endedOn: null, flags };
  const from = issueOf(last.event);
  const status: LatinStatus = {
    ...last.state,
    tone: TONE[last.state.code],
    date: last.code === "21.1" ? endedOn : last.event.date,
    basis: from ? `INPI gazette (RPI) ${from}, dispatch ${last.code} "${inpiTitle(last.code)}"` : `INPADOC event ${last.event.code}${last.event.description ? ` "${last.event.description}"` : ""}`,
    verified: true,
  };
  return { status, endedOn: last.code === "21.1" ? endedOn : null, flags };
}

const TONE: Record<LatinStatusCode, LatinTone> = {
  granted: "positive", "grant-intended": "pending", examination: "pending", refused: "negative", "refusal-appealed": "pending", withdrawn: "negative", lapsed: "negative", "grant-cancelled": "negative", undetermined: "neutral", published: "neutral",
};

/** Utility models (MU; 20 / 21 / 22 in the current numbering) run 15 years. */
export const isUtilityModel = (key: string | null) => !!key && /^BR(MU|2[0-2])/.test(key);

/**
 * End of the Brazilian term: 20 years from the filing date INPI states (PCT: the international
 * filing date; divisional: the parent's), whatever "10 years from grant" the grant once said.
 */
export function brazilTerm(key: string | null, filed: ISODate | null, events: LegalEvent[]): { end: ISODate | null; basis: string | null } {
  const grants = events.filter((e) => /^16\.[13]$/.test(inpiCode(e) ?? "")).sort((a, b) => compareIso(a.date, b.date)).map(textOf);
  const stated = grants.map((t) => /20 \(VINTE\)\s+ANOS CONTADOS A PARTIR DE\s+(\d{2})\/(\d{2})\/(\d{4})/.exec(t)).filter(Boolean).at(-1);
  if (isUtilityModel(key)) return { end: filed ? addMonths(filed, 180) : null, basis: filed ? "utility model: filing date + 15 years" : null };
  if (stated) {
    const from = parseEpoDate(stated.slice(1).reverse().join("-"));
    if (from) return { end: addMonths(from, 240), basis: `INPI: 20 years from ${formatDate(from)}` };
  }
  const void10 = grants.some((t) => /10 \(DEZ\)\s+ANOS/.test(t));
  return { end: filed ? addMonths(filed, 240) : null, basis: filed ? `filing date + 20 years${void10 ? ' (the "10 years from grant" of the grant is void: ADI 5529)' : ""}` : null };
}

// ── Joining the index with the INPADOC family ─────────────────────────────────

/** The index's dispatches as legal events; `influence` names the gazette issue. */
export function inpiEvents(rec: InpiRecord, issues: Record<string, ISODate>): LegalEvent[] {
  return rec.e.map(([issue, code, text]) => ({
    code: `RPI ${code}`,
    description: inpiTitle(code),
    date: issues[String(issue)] ?? null,
    influence: `RPI ${issue}`,
    text: text ? [text] : [],
  }));
}

/** INPI's dispatches plus the INPADOC events they do not contain (before 2007, owner changes). */
function mergeEvents(own: LegalEvent[], epo: LegalEvent[]): LegalEvent[] {
  const known = new Set(own.map((e) => `${inpiCode(e)}|${e.date}`));
  const appeals = new Set(own.filter((e) => /^RPI (\d{3}|PR)/.test(e.code)).map((e) => e.date));
  return [...own, ...epo.filter((e) => !known.has(`${inpiCode(e)}|${e.date}`) && !(inpiCode(e) === null && appeals.has(e.date)))].sort((a, b) => compareIso(a.date, b.date));
}

/** Numbers to look up for a family: its PCT publications and its Brazilian members. */
export function inpiWanted(fam: PatentFamily): { wo: string[]; br: string[] } {
  const uniq = (l: (string | null)[]) => [...new Set(l.filter((x): x is string => !!x))];
  return {
    wo: uniq(fam.members.filter((m) => m.publication.country === "WO").map((m) => woKey(m.publication.docNumber))),
    br: uniq(fam.members.map(brOf)),
  };
}

const nationalRecord = (rec: InpiRecord, meta: InpiMeta): NationalRecord => ({
  source: "INPI gazette (RPI)", issue: meta.last, asOf: meta.lastDate, title: rec.t ?? null, holder: rec.h ?? null, divisionalOf: rec.p ?? null, filed: rec.f ?? null,
});

/**
 * The family with INPI's own record of each Brazilian application: events from the gazette, plus
 * the applications the INPADOC family does not hold — national phases of its PCT publications and
 * divisionals.
 */
export function withInpiRecords(fam: PatentFamily, data: InpiData): PatentFamily {
  const { meta, records, byWo } = data;
  const held = new Set<string>();
  const members = fam.members.map((m) => {
    const k = brOf(m);
    const rec = k ? records.get(k) : undefined;
    if (!k) return m;
    const first = !held.has(k);
    held.add(k);
    if (!rec) return m;
    // The events of an application are kept once, on its first publication.
    const epo = first ? fam.members.filter((o) => brOf(o) === k).flatMap((o) => o.legal) : [];
    return { ...m, national: nationalRecord(rec, meta), legal: first ? mergeEvents(inpiEvents(rec, meta.issues), epo) : [] };
  });

  const added: FamilyMember[] = [];
  const grantKind = (k: string) => (isUtilityModel(k) ? "Y1" : "B1");
  /** Date of the grant when INPI's grant stands (or stood until the patent ended). */
  const grantOf = (rec: InpiRecord, legal: LegalEvent[]): { date: ISODate | null } | null => {
    const st = readDispatches(legal).status?.code;
    const grant = [...rec.e].reverse().find((e) => e[1] === "16.1");
    return grant && (st === "granted" || st === "lapsed" || st === "grant-cancelled") ? { date: meta.issues[String(grant[0])] ?? null } : null;
  };
  // The EPO often has only the application of a patent INPI has granted.
  for (const k of held) {
    const own = members.filter((m) => brOf(m) === k);
    const rec = records.get(k);
    if (!rec || own.some((m) => /^[BCY]/.test(m.publication.kind ?? ""))) continue;
    const grant = grantOf(rec, own.flatMap((m) => m.legal));
    if (grant) added.push({ ...own[0], publication: { ...own[0].publication, kind: grantKind(k), date: grant.date }, legal: [] });
  }
  const add = (k: string, priorities: DocRef[], familyId: string | null) => {
    const rec = records.get(k);
    if (!rec || held.has(k)) return;
    held.add(k);
    const doc = k.slice(2);
    const date = (codes: string[]) => meta.issues[String(rec.e.find((e) => codes.includes(e[1]))?.[0])] ?? null;
    const base = { familyId, application: { country: "BR", docNumber: doc, kind: "A", date: rec.f ?? null }, priorities, national: nationalRecord(rec, meta) };
    const legal = inpiEvents(rec, meta.issues);
    added.push({ ...base, publication: { country: "BR", docNumber: doc, kind: isUtilityModel(k) ? "U2" : "A2", date: date(["1.3", "3.1", "3.2"]) ?? date(["1.1", "2.4", "2.1", "2.10"]) }, legal });
    const grant = grantOf(rec, legal);
    if (grant) added.push({ ...base, publication: { country: "BR", docNumber: doc, kind: grantKind(k), date: grant.date }, legal: [] });
  };

  for (const wo of fam.members) {
    if (wo.publication.country !== "WO") continue;
    const pct = pctOf(wo.application, true);
    const p = pct ? /^([A-Z]{2})(\d{4})-(\d+)$/.exec(pct) : null;
    const priorities: DocRef[] = p ? [...wo.priorities, { country: "WO", docNumber: `${p[2]}${p[1]}${p[3]}`, kind: "W", date: wo.application?.date ?? null }] : wo.priorities;
    for (const k of byWo.get(woKey(wo.publication.docNumber) ?? "") ?? []) add(k, priorities, wo.familyId);
  }
  // Divisionals (and their divisionals) share the priorities of their parent.
  for (const pool = [...members, ...added]; pool.length; ) {
    const m = pool.shift()!;
    const k = brOf(m);
    const rec = k ? records.get(k) : undefined;
    const before = added.length;
    for (const kin of [...(rec?.d ?? []), ...(rec?.p ? [rec.p] : [])]) add(kin, m.priorities, m.familyId);
    pool.push(...added.slice(before));
  }
  return { ...fam, members: [...members, ...added] };
}
