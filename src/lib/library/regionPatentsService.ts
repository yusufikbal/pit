import "server-only";
import { getInpiMeta, withBrazil } from "../brazil/inpiStore";
import { addMonths } from "../dates";
import { withUae } from "../gulf/ipdlStore";
import { EpoError } from "../epo/errors";
import type { PatentFamily } from "../epo/familyParser";
import { buildLatinResult } from "../latin/buildLatin";
import { normalizePatentNumber } from "../patentNumber";
import { getFamilyWithLegal } from "../services/familyService";
import { grantedSpcs, spcEvents } from "../spc/fromLegal";
import { nationalStatus } from "../epo/nationalStatus";
import { EPC_SINCE } from "../epo/familyParser";
import { EPO_NOT_FOUND } from "./check";
import type { DrugRegionPatents } from "./regions";

/** The family's PCT application and the national-phase deadline (earliest priority + 30 months). */
function pctOf(fam: PatentFamily) {
  const wo = fam.members.find((m) => m.publication.country === "WO");
  const priorities = fam.members.flatMap((m) => m.priorities.map((p) => p.date)).filter((d): d is string => !!d).sort();
  const filingDate = wo?.application?.date ?? null;
  if (!wo) return null;
  const start = priorities[0] ?? filingDate;
  return {
    wo: `WO${wo.publication.docNumber}${wo.publication.kind ?? ""}`,
    filingDate,
    priorityDate: priorities[0] ?? null,
    deadline: start ? addMonths(start, 30) : null,
  };
}

/** PCT applications of one EP family asked for in the UAE register (the EP's own first). */
const UAE_PER_EP = 3;
/** Time a drug page may spend on the UAE register; what is left is answered from PIT's copy the next time. */
const UAE_BUDGET = 25_000;

/** One EP patent of a drug: its US, Canadian and Latin American family members, PCT route, EP filing date and granted SPCs. */
export async function regionPatents(ep: string, uaeUntil = 0): Promise<DrugRegionPatents> {
  try {
    const num = normalizePatentNumber(ep);
    const fam = await getFamilyWithLegal(num);
    const now = new Date();
    const epGrant =
      fam.members
        .filter((m) => m.publication.country === "EP" && m.publication.docNumber === num.number && /^B/.test(m.publication.kind ?? ""))
        .map((m) => m.publication.date)
        .filter((d): d is string => !!d)
        .sort()[0] ?? null;
    const ca = buildLatinResult(fam, num.display, num.number, now, "canada");
    const la = buildLatinResult(await withBrazil(fam), num.display, num.number, now, "latin");
    const inpi = await getInpiMeta();
    const us = buildLatinResult(fam, num.display, num.number, now, "us");
    const uae = await withUae(fam, { country: "EP", docNumber: num.number }, uaeUntil, UAE_PER_EP);
    const sa = buildLatinResult(uae.fam, num.display, num.number, now, "saudi");
    const east = buildLatinResult(fam, num.display, num.number, now, "east");
    return {
      ep,
      us: [...us.direct, ...us.related],
      canada: [...ca.direct, ...ca.related],
      latin: [...la.direct, ...la.related],
      saudi: [...sa.direct, ...sa.related],
      east: [...east.direct, ...east.related],
      uae: uae.check,
      pct: pctOf(fam),
      inpi: inpi ? { issue: inpi.last, asOf: inpi.lastDate } : null,
      epFiling: fam.members.find((m) => m.publication.country === "EP" && m.publication.docNumber === num.number)?.application?.date ?? null,
      epGrant,
      // Türkiye: validation and annual fees reported by TÜRKPATENT to the EPO (only for a granted EP).
      // Türkiye and the Eastern European EPC states: validation, annual fees and lapses reported to the EPO.
      national: epGrant ? Object.fromEntries(["TR", ...Object.keys(EPC_SINCE)].map((c) => [c, nationalStatus(fam, num.number, c, epGrant)])) : {},
      // SPCs of this EP only: other EPs of the family can have their own.
      spc: grantedSpcs(spcEvents(fam).filter((e) => !e.publication.startsWith("EP") || e.publication.startsWith(`EP${num.number}`))),
      error: null,
    };
  } catch (e) {
    const msg = e instanceof EpoError && e.code === "PATENT_NOT_FOUND" ? EPO_NOT_FOUND : e instanceof EpoError ? e.message : "Not retrieved.";
    if (!(e instanceof EpoError)) console.error("[PIT] drug-regions", ep, e);
    return { ep, us: [], canada: [], latin: [], saudi: [], east: [], pct: null, epFiling: null, spc: [], error: msg };
  }
}

/** Several EP numbers, three at a time, in the order given. `liveUae`: ask the UAE register too (else stored answers only). */
export async function regionPatentsMany(eps: string[], liveUae = false): Promise<DrugRegionPatents[]> {
  const until = liveUae ? Date.now() + UAE_BUDGET : 0;
  const out: DrugRegionPatents[] = [];
  let next = 0;
  async function worker() {
    while (next < eps.length) out.push(await regionPatents(eps[next++], until));
  }
  await Promise.all([worker(), worker(), worker()]);
  return out.sort((a, b) => eps.indexOf(a.ep) - eps.indexOf(b.ep));
}
