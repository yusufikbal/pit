import "server-only";
import { todayIso } from "../dates";
import type { PatentFamily } from "../epo/familyParser";
import { relationOf } from "../latin/buildLatin";
import { readRaw, writeRaw } from "../library/store";
import { withGcc } from "./gcc";
import { parseIpdl, pctsOf, searchTerm, uaeStatus, withUaeRecords, type UaeCheck, type UaeLookup } from "./ipdl";

/**
 * Asks the UAE patent register for the PCT applications of a family, a few at a time, and keeps
 * every answer in PIT's store: the register is asked again only when the copy is old.
 */
const BASE = "https://eservices.moec.gov.ae/patent";
const DAY = 86400_000;
const FRESH_PENDING = 7 * DAY;
const FRESH = 30 * DAY;
const MAX_PER_FAMILY = 6;
const TIMEOUT = 12_000;
/** After repeated failures the register is left alone for a while. */
const PAUSE = 5 * 60_000;

const memory = new Map<string, UaeLookup>();
let version: { at: number; token: string } | null = null;
let failures = 0;
let pausedUntil = 0;
let running = 0;
const waiting: (() => void)[] = [];

/** At most two requests at the same time in this process. */
async function slot<T>(run: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    return await run();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

const UA = { "User-Agent": "PIT-patent-research/1.0" };

async function moduleVersion(): Promise<string> {
  if (version && Date.now() - version.at < DAY) return version.token;
  const res = await fetch(`${BASE}/moduleservices/moduleversioninfo?${Date.now()}`, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const token = ((await res.json()) as { versionToken?: string }).versionToken;
  if (!token) throw new Error("unexpected version answer");
  version = { at: Date.now(), token };
  return token;
}

const list = (empty: unknown) => ({ List: [], EmptyListItem: empty });
const options = list({ Value: "", Label: "", ImageUrlOrIconClass: "" });
const NO_DATE = "1900-01-01";

/** The page's own search request, with only the PCT number filled in. */
function requestBody(moduleToken: string, term: string) {
  const dates = ["ApplicationDate", "FilingDate", "RegistrationDate", "PCTInternationalApplicationDate", "ApplicationPublicationDate", "PriorityDate"];
  return {
    versionInfo: { moduleVersion: moduleToken, apiVersion: "LKVnt2McapQ+6LcVlx02lg" },
    viewName: "IPDL.IPDLListingPatent",
    screenData: {
      variables: {
        TextVar2: NO_DATE,
        StartIndex: 0,
        MaxRecords: 50,
        Filters: {
          ApplicantType: list(0), ApplicationType: list(0), LegalStatusGroup: list(0), LegalStatus: list(0),
          Title: "", Claims: "", Abstract: "", Description: "", ClassificationText: "", Classification: list(""),
          ApplicationNumber: "", PCTInternationalApplicationNumber: term, RegistrationNumber: "", ReceivingNumber: "",
          ...Object.fromEntries(dates.flatMap((d) => [[`${d}From`, NO_DATE], [`${d}To`, NO_DATE]])),
          RegistrationPublicationDateFrom: NO_DATE, RegistrationPublicationDateTO: NO_DATE,
          PriorityNumber: "", PriorityCountry: list(0), OwnerName: "", Inventor_DesignerName: "", PatentIntentionSellLicense: 0,
        },
        Conditioning: Object.fromEntries(Array.from({ length: 24 }, (_, i) => [`Cond${i + 1}`, 0])),
        PriorityCountryDropDownOption: options, ApplicantTypeDropDownOption: options, ApplicationTypeDropDownOption: options,
        LegalStatusGroupDropDownOption: options, LegalStatusDropDownOption: options, ClassificationsDropDownOption: options,
        ISClassificationPopupShown: false, IPCID: "0", Domain: 36, _domainInDataFetchStatus: 1, IsIPDL: true, _isIPDLInDataFetchStatus: 1,
      },
    },
  };
}

async function ask(pct: string): Promise<UaeLookup> {
  const term = searchTerm(pct);
  if (!term) throw new Error("not a PCT number");
  const token = await moduleVersion();
  const res = await fetch(`${BASE}/screenservices/MOE_PMP_Admin_CW/Dossier/DossierSearch/DataActionGetPatentDosierData`, {
    method: "POST",
    // The page's anonymous (not signed-in) token: the same constant for every visitor, not a credential.
    headers: { ...UA, "Content-Type": "application/json; charset=UTF-8", Accept: "application/json", "OutSystems-locale": "en-US", "X-CSRFToken": "T6C+9iB49TLra4jEsMeSckDMNhQ=" },
    body: JSON.stringify(requestBody(token, term)),
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const records = parseIpdl(await res.json(), pct);
  // Another shape (the page was changed) is a failure, never "no record".
  if (!records) {
    version = null;
    throw new Error("unexpected answer");
  }
  return { pct, asOf: todayIso(), records };
}

const copyName = (pct: string) => `uae-ipdl-${pct}.json`;
const isFresh = (l: UaeLookup) => Date.now() - Date.parse(l.asOf) < (l.records.some((r) => uaeStatus(r).code === "examination") ? FRESH_PENDING : FRESH);

/**
 * One PCT application: PIT's copy while fresh, else the register, else the old copy. Null: no answer.
 * The register is not asked after `until` (a time in ms; 0 = stored answers only).
 */
export async function lookupUae(pct: string, until: number): Promise<UaeLookup | null> {
  const copy = memory.get(pct) ?? (JSON.parse((await readRaw(copyName(pct)).catch(() => null)) ?? "null") as UaeLookup | null);
  if (copy) memory.set(pct, copy);
  const closed = () => Date.now() > until || Date.now() < pausedUntil;
  if ((copy && isFresh(copy)) || closed()) return copy;
  try {
    // The site drops a connection now and then: one more try.
    const value = await slot(async () => (closed() ? null : ask(pct).catch(() => ask(pct))));
    if (!value) return copy;
    failures = 0;
    memory.set(pct, value);
    if (memory.size > 2000) memory.delete(memory.keys().next().value!);
    await writeRaw(copyName(pct), JSON.stringify(value)).catch(() => undefined);
    return value;
  } catch (e) {
    console.error("[PIT] UAE patent register", pct, (e as Error).message);
    if (++failures >= 3) {
      pausedUntil = Date.now() + PAUSE;
      failures = 0;
    }
    return copy;
  }
}

/** The family with the UAE register's records and the GCC patents known so far, and what was checked. `max`: PCT applications asked for, the searched one first. */
export async function withUae(fam: PatentFamily, anchor: { country: string; docNumber: string }, until: number, max = MAX_PER_FAMILY): Promise<{ fam: PatentFamily; check: UaeCheck }> {
  const own = fam.members.filter((m) => m.publication.country === anchor.country && m.publication.docNumber === anchor.docNumber);
  const all = pctsOf(fam, (m) => relationOf(m, own) === "direct");
  const pcts = all.slice(0, max);
  const got = await Promise.all(pcts.map((p) => lookupUae(p, until)));
  const lookups = got.filter((l): l is UaeLookup => !!l);
  return {
    fam: withGcc(withUaeRecords(fam, lookups)),
    check: { checked: lookups.map((l) => ({ pct: l.pct, asOf: l.asOf, found: l.records.length })), failed: [...pcts.filter((_, i) => !got[i]), ...all.slice(max)] },
  };
}
