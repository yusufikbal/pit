/**
 * OPS Register XML → RawRegister.
 *
 * Verified against real OPS v3.2 responses (see __fixtures__):
 *  - Namespace prefixes vary (live responses use ns2:/ns3:, the guide uses
 *    ops:/reg:), so prefixes are stripped and local names are matched.
 *  - Many biblio elements are history lists (one block per change, each with
 *    change-date / change-gazette-num). The newest block is used.
 *  - Appeal data lives in office-specific-bib-data/ep-appeal-data.
 *  - ep-patent-status change-date is NOT the grant date; the grant date is the
 *    publication date of the B publication (mention of grant).
 */
import { XMLParser } from "fast-xml-parser";
import { parseEpoDate } from "../dates";
import type { Party } from "../types";
import {
  emptyRawRegister,
  type RawAppeal,
  type RawDocumentId,
  type RawEvent,
  type RawOpponent,
  type RawProceduralStep,
  type RawRegister,
  type RawStatus,
} from "./registerModel";

type Node = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  processEntities: true,
});

function arr<T = Node>(v: unknown): T[] {
  if (v === undefined || v === null) return [];
  return (Array.isArray(v) ? v : [v]) as T[];
}

function text(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v === "string") return v.trim() || null;
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === "object") {
    const t = (v as Node)["#text"];
    return t === undefined ? null : text(t);
  }
  return null;
}

function attr(v: unknown, name: string): string | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const a = (v as Node)[`@_${name}`];
  return a === undefined || a === null ? null : String(a).trim() || null;
}

function child(v: unknown, name: string): unknown {
  if (!v || typeof v !== "object") return undefined;
  if (Array.isArray(v)) return child(v[0], name);
  return (v as Node)[name];
}

/** Date from an element containing <date>…</date>. */
function dateOf(v: unknown) {
  return parseEpoDate(text(child(v, "date")));
}

/** Newest block of a history list (by change-date, then document order). */
function newest(v: unknown): Node | null {
  const items = arr<Node>(v);
  if (items.length === 0) return null;
  let best = items[0];
  for (const it of items) {
    const a = attr(it, "change-date") ?? "";
    const b = attr(best, "change-date") ?? "";
    if (a > b) best = it;
  }
  return best;
}

function documentId(ref: unknown): RawDocumentId | null {
  const d = child(ref, "document-id");
  if (!d) return null;
  return {
    country: text(child(d, "country")),
    docNumber: text(child(d, "doc-number")),
    kind: text(child(d, "kind")),
    date: dateOf(d),
    gazette: attr(ref, "change-gazette-num"),
  };
}

function addressOf(addressbook: unknown): { address: string | null; country: string | null } {
  const a = child(addressbook, "address");
  if (!a || typeof a !== "object") return { address: null, country: null };
  const parts: string[] = [];
  let country: string | null = null;
  for (const [k, v] of Object.entries(a as Node)) {
    if (k.startsWith("@_")) continue;
    if (k === "country") {
      country = text(v);
      continue;
    }
    for (const item of arr(v)) {
      const t = text(item);
      if (t) parts.push(t);
    }
  }
  return { address: parts.join(", ") || null, country };
}

function partyOf(node: unknown): Party | null {
  const ab = child(node, "addressbook");
  const name = text(child(ab, "name"));
  if (!name) return null;
  const { address, country } = addressOf(ab);
  return { name, address, country };
}

export class RegisterParseError extends Error {}

export function parseRegisterXml(xml: string): RawRegister {
  let doc: Node;
  try {
    doc = parser.parse(xml) as Node;
  } catch (e) {
    throw new RegisterParseError(`Invalid XML from OPS: ${(e as Error).message}`);
  }

  const wpd = doc["world-patent-data"];
  const search = child(wpd, "register-search");
  const docs = child(search, "register-documents");
  const registerDoc = arr<Node>(child(docs, "register-document"))[0];
  if (!registerDoc) throw new RegisterParseError("No register-document in OPS response.");

  const raw = emptyRawRegister();

  // ── Statuses ──
  const statuses = child(registerDoc, "ep-patent-statuses");
  raw.statuses = arr<Node>(child(statuses, "ep-patent-status"))
    .map<RawStatus>((s) => ({
      code: attr(s, "status-code"),
      text: text(s) ?? "",
      date: parseEpoDate(attr(s, "change-date")),
    }))
    .filter((s) => s.text)
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  if (raw.statuses.length === 0) {
    const s = attr(registerDoc, "status");
    if (s) raw.statuses.push({ code: null, text: s, date: null });
  }

  // ── Bibliographic data ──
  const biblio = child(registerDoc, "bibliographic-data");
  if (biblio) {
    raw.constituentsPresent.biblio = true;

    raw.publications = arr(child(biblio, "publication-reference"))
      .map(documentId)
      .filter((d): d is RawDocumentId => !!d);

    const appRefs = arr(child(biblio, "application-reference"))
      .map(documentId)
      .filter((d): d is RawDocumentId => !!d);
    raw.applicationRef = appRefs.find((d) => d.country === "EP") ?? appRefs[0] ?? null;

    const prio = newest(child(biblio, "priority-claims"));
    raw.priorities = arr(child(prio, "priority-claim")).map((p) => ({
      country: text(child(p, "country")),
      docNumber: text(child(p, "doc-number")),
      kind: attr(p, "kind"),
      date: dateOf(p),
    }));

    // Titles: keep the newest per language.
    const titleByLang = new Map<string, { text: string; changeDate: string }>();
    for (const t of arr(child(biblio, "invention-title"))) {
      const lang = attr(t, "lang") ?? "?";
      const value = text(t);
      if (!value) continue;
      const cd = attr(t, "change-date") ?? "";
      const prev = titleByLang.get(lang);
      if (!prev || cd > prev.changeDate) titleByLang.set(lang, { text: value, changeDate: cd });
    }
    raw.titles = [...titleByLang.entries()].map(([lang, v]) => ({ lang, text: v.text }));

    const parties = child(biblio, "parties");
    const applicants = newest(child(parties, "applicants"));
    raw.applicants = arr(child(applicants, "applicant"))
      .map(partyOf)
      .filter((p): p is Party => !!p);

    // ── Opposition data (history list; newest block holds all opponents) ──
    const oppBlocks = arr<Node>(child(biblio, "opposition-data"));
    raw.oppositionDataPresent = oppBlocks.length > 0;
    const opp = newest(oppBlocks);
    if (opp) {
      raw.opponents = arr(child(opp, "opponent")).map<RawOpponent>((o) => {
        const party = partyOf(o) ?? { name: "Not available", address: null, country: null };
        const agent = arr(child(o, "agent"))[0];
        const statusNode = child(o, "opponent-status");
        return {
          ...party,
          sequence: attr(o, "sequence") ? Number(attr(o, "sequence")) : null,
          status: attr(statusNode, "status"),
          statusDate: dateOf(statusNode),
          filingDate: dateOf(child(o, "date-opposition-filed")),
          representative: agent ? partyOf(agent) : null,
        };
      });
      raw.oppositionNotFiledDate = dateOf(child(opp, "opposition-not-filed"));
      raw.oppositionRejectedDate = dateOf(child(opp, "date-rejected"));
      raw.oppositionTerminatedDate = dateOf(child(opp, "date-terminated"));
      raw.oppositionNotFiledPresent = child(opp, "opposition-not-filed") !== undefined;
    }

    // ── Revocation / amended maintenance ──
    raw.revocationDate = dateOf(newest(child(biblio, "date-of-revocation")));
    const dre = child(biblio, "dates-rights-effective");
    raw.maintainedAmendedDate = dateOf(newest(child(dre, "patent-maintained-as-amended")));

    // ── Appeals ──
    const osbd = arr(child(biblio, "office-specific-bib-data"));
    for (const block of osbd) {
      for (const ap of arr(child(block, "ep-appeal-data"))) {
        const resultNode = arr(child(ap, "ep-appeal-result"))[0];
        const appeal: RawAppeal = {
          caseNumber: attr(ap, "appeal-num"),
          phase: attr(ap, "appeal-phase"),
          filingDate: dateOf(ap),
          statementOfGroundsDate: dateOf(child(ap, "ep-date-statement-of-grounds-filed")),
          decisionDispatchDate: dateOf(child(ap, "ep-date-dispatch-decision-boa")),
          interlocutoryRevisionDate: dateOf(child(ap, "ep-date-interlocutory-revision")),
          appealFeeDate: dateOf(child(ap, "ep-date-payment-appeal-fee")),
          decisionDate: parseEpoDate(attr(resultNode, "date")),
          result: text(resultNode),
          texts: [],
        };
        raw.appeals.push(appeal);
      }
    }
  }

  // ── Procedural steps ──
  const procData = arr(child(registerDoc, "procedural-data"));
  for (const pd of procData) {
    for (const s of arr(child(pd, "procedural-step"))) {
      const step: RawProceduralStep = {
        id: attr(s, "id"),
        code: text(child(s, "procedural-step-code")),
        phase: attr(s, "procedure-step-phase"),
        texts: arr(child(s, "procedural-step-text"))
          .map((t) => ({ type: attr(t, "step-text-type"), text: text(t) ?? "" }))
          .filter((t) => t.text),
        dates: arr(child(s, "procedural-step-date"))
          .map((d) => ({ type: attr(d, "step-date-type"), date: dateOf(d) }))
          .filter((d): d is { type: string | null; date: string } => !!d.date),
        result: text(child(s, "procedural-step-result")),
        extras: {},
      };
      raw.proceduralSteps.push(step);
    }
  }
  raw.constituentsPresent.proceduralSteps = procData.length > 0;

  // ── Events (each dossier-event may be wrapped in its own events-data) ──
  const eventsData = arr(child(registerDoc, "events-data"));
  for (const ed of eventsData) {
    for (const ev of arr(child(ed, "dossier-event"))) {
      const gaz = child(ev, "gazette-reference");
      const event: RawEvent = {
        id: attr(ev, "id"),
        code: text(child(ev, "event-code")),
        date: dateOf(child(ev, "event-date")),
        text: text(child(ev, "event-text")),
        gazetteNumber: text(child(gaz, "gazette-num")),
        gazetteDate: dateOf(gaz),
      };
      raw.events.push(event);
    }
  }
  raw.constituentsPresent.events = eventsData.length > 0;

  // Grant date = publication date of the EP B publication (mention of grant).
  const bPubs = raw.publications
    .filter((p) => p.country === "EP" && p.kind && /^B/.test(p.kind) && p.date)
    .sort((a, b) => (a.date! < b.date! ? -1 : 1));
  raw.grantDate = bPubs.find((p) => p.kind === "B1")?.date ?? bPubs[0]?.date ?? null;

  return raw;
}
