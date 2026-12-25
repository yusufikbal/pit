import "server-only";
import { getInpiMeta, withBrazil } from "../brazil/inpiStore";
import { loadPatentRegister } from "../canada/patentRegisterStore";
import { todayIso } from "../dates";
import { opsGet } from "../epo/client";
import { EpoError } from "../epo/errors";
import { storageMode } from "../library/store";
import { InvalidPatentNumberError, normalizeAnyNumber, normalizePatentNumber } from "../patentNumber";
import { withEpPhase } from "../epo/phases";
import { findEpPhase, getFamilyWithLegal } from "../services/familyService";
import { anchorOf } from "../services/latinService";
import { getPatent } from "../services/patentService";
import { buildPatentReport, epDocOf, type PatentReport, type ReportInput } from "./counterparts";

export interface Wanted {
  number: string;
  year: string | null;
  note: string | null;
}

/** "EP3043773~2034~Formulation": number, the requester's year and text (both optional). */
export function parseWanted(v: string): Wanted | null {
  const [number, year, ...note] = v.split("~").map((s) => s.trim());
  if (!number || number.length > 40) return null;
  return { number, year: /^\d{4}$/.test(year ?? "") ? year : null, note: note.join(" ").slice(0, 160) || null };
}

const decode = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

/** Title and first applicant from a biblio reply (English title when there is one). */
export function readBiblio(xml: string): { title: string | null; applicant: string | null } {
  const titles = [...xml.matchAll(/<invention-title([^>]*)>([\s\S]*?)<\/invention-title>/g)];
  const title = titles.find((t) => /lang="en"/.test(t[1])) ?? titles[0];
  const applicant = /<applicant\b[^>]*data-format="epodoc"[^>]*>[\s\S]*?<name>([\s\S]*?)<\/name>/.exec(xml);
  return { title: title ? decode(title[2]) || null : null, applicant: applicant ? decode(applicant[1]).replace(/\s*\[[A-Z]{2}\]$/, "") || null : null };
}

/** The report asks the EPO for several records at once: when the rate limit answers, wait as told and try again. */
async function patient<T>(stopAt: number, call: () => Promise<T>): Promise<T> {
  for (;;) {
    try {
      return await call();
    } catch (e) {
      const wait = e instanceof EpoError && e.code === "RATE_LIMIT_EXCEEDED" ? Math.max(1, e.retryAfterSeconds ?? 5) * 1000 : null;
      if (wait === null || Date.now() + wait > stopAt) throw e;
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

/** Register readings of other family EPs per patent (each costs a Register request). */
const MAX_FAMILY_EPS = 4;

async function one(w: Wanted, hcListed: ReportInput["hcListed"], today: string, stopAt: number, listed: Set<string>): Promise<PatentReport> {
  const failed = (error: string): PatentReport => ({
    input: w.number, note: w.note, givenYear: w.year, number: w.number, title: null, applicant: null, priority: null, filed: null, granted: null, expires: null, wo: null, ep: null,
    epStatus: { label: "", tone: "unknown", detail: null }, pctNote: null, countries: [], remarks: [], inpi: null, error,
  });
  try {
    const num = normalizeAnyNumber(w.number);
    let family = await patient(stopAt, () => getFamilyWithLegal(num));
    const anchor = anchorOf(num, family);
    // A WO without an EP document in the family: the Register knows whether it entered the EP phase.
    const wo = anchor.country === "WO" ? family.members.find((m) => m.publication.country === "WO" && m.publication.docNumber === anchor.docNumber) : undefined;
    const phase = wo && !epDocOf(family, anchor) ? await findEpPhase(family, anchor.docNumber, (c) => patient(stopAt, c)) : null;
    if (wo && phase) family = withEpPhase(family, wo, phase);
    family = await withBrazil(family);
    const inpi = await getInpiMeta();
    const epDoc = epDocOf(family, anchor);
    // Entered but not published by the EPO: no publication number to read the status with.
    const unpublished: ReportInput["register"] = { code: /withdrawn/i.test(phase?.status ?? "") ? "APPLICATION_WITHDRAWN" : /refused/i.test(phase?.status ?? "") ? "APPLICATION_REFUSED" : "UNDER_EXAMINATION", epoText: phase?.status ?? null, title: null, applicant: null };
    const register = phase && !phase.docNumber ? unpublished : epDoc
      ? await patient(stopAt, () => getPatent(normalizePatentNumber(`EP${epDoc}`), `EP${epDoc}`)).then(
          (r) => ({ code: r.status.code, epoText: r.status.epoStatusText, title: r.patent.title, applicant: r.patent.proprietors[0]?.name ?? null, validation: r.patent.validationStates }),
          (e) => (console.warn("[PIT] report: register", epDoc, (e as Error).message), null),
        )
      : null;
    // The other EPs of the INPADOC family, except those the list already has as entries of their own.
    const docs = [...new Set(family.members.filter((m) => m.publication.country === "EP" && m.publication.docNumber).map((m) => m.publication.docNumber!))].filter((n) => n !== epDoc && !listed.has(n));
    const familyEps: NonNullable<ReportInput["familyEps"]> = [];
    for (const [i, doc] of docs.entries())
      familyEps.push({
        doc,
        register: i >= MAX_FAMILY_EPS ? null : await patient(stopAt, () => getPatent(normalizePatentNumber(`EP${doc}`), `EP${doc}`)).then((r) => ({ code: r.status.code, validation: r.patent.validationStates }), () => null),
      });
    const biblio = register?.title
      ? null
      : await patient(stopAt, () => opsGet(`/rest-services/published-data/publication/epodoc/${encodeURIComponent(num.epodoc)}/biblio`, "application/xml")).then((r) => readBiblio(r.body), () => null);
    return buildPatentReport({ input: num.display, note: w.note, givenYear: w.year, anchor, family, register, biblio, familyEps, hcListed, inpi: inpi ? { issue: inpi.last, asOf: inpi.lastDate } : null, today });
  } catch (e) {
    if (e instanceof InvalidPatentNumberError) return failed("Patent numarası okunamadı.");
    if (e instanceof EpoError) return failed(e.code === "PATENT_NOT_FOUND" ? "Bu numara EPO aile verisinde bulunamadı." : e.code === "RATE_LIMIT_EXCEEDED" || e.code === "TIMEOUT" ? "EPO şu an yoğun. Bir dakika sonra dosyayı yeniden indirin." : e.message);
    console.error("[PIT] report", w.number, e);
    return failed("Beklenmeyen bir hata oluştu.");
  }
}

/** Reports for several numbers, two at a time, in the order given. */
export async function buildReports(wanted: Wanted[]): Promise<PatentReport[]> {
  const today = todayIso();
  // Inside the function's 60 seconds; families already read stay in PIT's cache for the next download.
  const stopAt = Date.now() + 45_000;
  const reg = storageMode() ? await loadPatentRegister().catch(() => null) : null;
  const brand = new Map((reg?.drugs ?? []).map((x) => [x.drugId, x.brand]));
  const hc: NonNullable<ReportInput["hcListed"]> = new Map();
  for (const p of reg?.patents ?? []) {
    const e = hc.get(p.patent) ?? { expires: p.expires, brands: [] };
    const b = brand.get(p.drugId);
    if (b && !e.brands.includes(b)) e.brands.push(b);
    hc.set(p.patent, e);
  }
  const listed = new Set(
    wanted.flatMap((w) => {
      try {
        const n = normalizeAnyNumber(w.number);
        return n.country === "EP" ? [n.number] : [];
      } catch {
        return [];
      }
    }),
  );
  const out: PatentReport[] = new Array(wanted.length);
  let next = 0;
  const worker = async () => {
    while (next < wanted.length) {
      const i = next++;
      out[i] = await one(wanted[i], hc, today, stopAt, listed);
    }
  };
  await Promise.all([worker(), worker()]);
  return out;
}
