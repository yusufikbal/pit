import "server-only";
import { getEmaMedicines } from "../ema/fetch";
import { euProtection, referenceCandidates, type EparTypes } from "../ema/medicines";
import { getEparType } from "../ema/eparFetch";
import { mriFirstAuthorisation, mriProductsFor } from "../mri/model";
import { loadMri } from "../mri/store";
import { todayIso } from "../dates";
import { checkRecord, type RecordCheck } from "./check";
import { moleculePatent, patentTypeMap } from "./entry";
import type { Library, LibraryRecord } from "./model";
import { findMoleculePatent } from "./moleculeService";
import { recordPatentTypes } from "./patentTypeService";
import { regionPatentsMany } from "./regionPatentsService";
import { readRaw, writeRaw } from "./store";

const STORE = "pit-library/library-check.json";
const MAX_EPS = 20;

/** The last check of each record, for one version of the library. */
export interface LibraryCheckReport {
  /** `meta.updatedAt` of the library version that was checked. */
  libraryUpdatedAt: string;
  results: RecordCheck[];
}

export async function loadCheckReport(lib: Library | null): Promise<LibraryCheckReport | null> {
  if (!lib) return null;
  const raw = await readRaw(STORE).catch(() => null);
  const report = raw ? (JSON.parse(raw) as LibraryCheckReport) : null;
  if (!report || report.libraryUpdatedAt !== lib.meta.updatedAt) return { libraryUpdatedAt: lib.meta.updatedAt, results: [] };
  const titles = new Set(lib.records.map((r) => r.title));
  return { ...report, results: report.results.filter((x) => titles.has(x.title)) };
}

async function saveResult(lib: Library, result: RecordCheck) {
  const report = (await loadCheckReport(lib)) ?? { libraryUpdatedAt: lib.meta.updatedAt, results: [] };
  const results = [...report.results.filter((x) => x.title !== result.title), result];
  await writeRaw(STORE, JSON.stringify({ libraryUpdatedAt: lib.meta.updatedAt, results } satisfies LibraryCheckReport));
}

/** Checks one record of PIT's library and keeps the result with that library version. */
export async function checkLibraryRecord(lib: Library, r: LibraryRecord): Promise<RecordCheck> {
  const result = await checkRecordOfficial(r);
  await saveResult(lib, result).catch((e) => console.warn("[PIT] library check store", (e as Error).message));
  return result;
}

/**
 * Checks one record against the EPO families, EMA medicines data (with EPAR legal type) and the
 * uploaded MRI exports. Nothing is stored: also used for files checked without publishing them.
 */
export async function checkRecordOfficial(r: LibraryRecord): Promise<RecordCheck> {
  // What each named patent protects (claim 1): the molecule patent must claim the compound.
  const types = await recordPatentTypes(r);
  const typeMap = patentTypeMap(types);
  let found: string | null = null;
  if (!moleculePatent(r, typeMap)) {
    try {
      const f = await findMoleculePatent(r, false, typeMap);
      if (f.ep && (f.confidence === "high" || f.confidence === "medium")) found = f.ep;
    } catch {
      /* not found: the molecule patent is not checked */
    }
  }
  const eps = [...new Set([...r.patents.map((p) => p.ep).filter((x): x is string => !!x), ...(found ? [found] : [])])].slice(0, MAX_EPS);
  const [family, ema, mri] = await Promise.all([
    eps.length ? regionPatentsMany(eps) : Promise.resolve([]),
    getEmaMedicines().catch(() => null),
    loadMri().catch(() => null),
  ]);
  // EPAR legal type of the reference candidates (hybrid / generic medicines are never the reference).
  const epar: EparTypes = {};
  if (ema)
    await Promise.all(
      referenceCandidates(r.ingredients, ema).map(async (m) => {
        const t = await getEparType(m.url!);
        if (t) epar[m.name] = { kind: t.kind, reference: t.reference };
      }),
    );
  const result = checkRecord({
    record: r,
    today: todayIso(),
    family,
    ema: ema ? euProtection(r.ingredients, ema, epar) : null,
    mriFirst: mriFirstAuthorisation(mriProductsFor(r.ingredients, mri)),
    foundMolecule: found,
    types,
  });
  const unread = types.filter((t) => t.type === "unknown" && t.note && !/no full-text claims/i.test(t.note));
  for (const t of unread) result.unchecked.push(`${t.ep} claim 1: ${t.note}`);
  if (!ema) result.unchecked.push("EMA medicines data: not reachable");
  return result;
}
