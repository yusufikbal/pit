import "server-only";
import type { PatentFamily } from "../epo/familyParser";
import { withReportedPhases } from "../epo/phases";
import { relationOf } from "../latin/buildLatin";
import { readRaw, writeRaw } from "../library/store";
import type { BrRegistrations } from "./anvisa";
import { inpiWanted, withInpiRecords, type InpiData, type InpiMeta, type InpiRecord } from "./inpi";

/**
 * PIT's index of INPI's weekly gazette: built and refreshed by .github/workflows/inpi-gazette.yml
 * (scripts/inpi-gazette.py) on the branch "inpi-data" of the repository, read here file by file.
 * Every file read is copied to PIT's own store, so a failed download never loses the data.
 */
const BASE = process.env.INPI_INDEX_URL?.replace(/\/+$/, "") || "https://raw.githubusercontent.com/yusufikbal/pit/inpi-data";
const META_FRESH = 6 * 3600 * 1000;
const RETRY = 10 * 60 * 1000;
/** Files kept in memory (1–6 MB each). */
const MAX_FILES = 16;

let meta: { at: number; value: InpiMeta } | null = null;
let failedAt = 0;
const files = new Map<string, { last: number; body: string }>();

async function download(path: string): Promise<string> {
  const res = await fetch(`${BASE}/${path}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
  return res.text();
}

const copyName = (path: string) => `inpi-${path.replace(/\//g, "-")}`;

export async function getInpiMeta(): Promise<InpiMeta | null> {
  if (meta && Date.now() - meta.at < META_FRESH) return meta.value;
  // After a failure the copy is used for a while before the source is asked again.
  if (Date.now() - failedAt > RETRY) {
    try {
      const body = await download("meta.json");
      const value = JSON.parse(body) as InpiMeta;
      if (!value.last || !value.issues) throw new Error("unexpected meta.json");
      if (meta?.value.last !== value.last) await writeRaw(copyName("meta.json"), body).catch(() => undefined);
      meta = { at: Date.now(), value };
      return value;
    } catch (e) {
      failedAt = Date.now();
      console.warn("[PIT] INPI index not read; using the stored copy", (e as Error).message);
    }
  }
  if (meta) return meta.value;
  const copy = await readRaw(copyName("meta.json")).catch(() => null);
  if (copy) meta = { at: Date.now() - META_FRESH + RETRY, value: JSON.parse(copy) as InpiMeta };
  return meta?.value ?? null;
}

/** One file of the index as text; null when it does not exist or cannot be read. */
async function file(path: string, last: number): Promise<string | null> {
  const known = files.get(path);
  if (known && known.last === last) {
    files.delete(path);
    files.set(path, known); // most recently used last
    return known.body;
  }
  const keep = (body: string) => {
    files.set(path, { last, body });
    for (const k of [...files.keys()].slice(0, Math.max(0, files.size - MAX_FILES))) files.delete(k);
    return body;
  };
  // The copy's first line names the issue it was read at.
  const copy = await readRaw(copyName(path)).catch(() => null);
  const at = copy ? Number(copy.slice(0, copy.indexOf("\n"))) : 0;
  const body = copy ? copy.slice(copy.indexOf("\n") + 1) : null;
  if (body && at === last) return keep(body);
  try {
    const fresh = await download(path);
    await writeRaw(copyName(path), `${last}\n${fresh}`).catch(() => undefined);
    return keep(fresh);
  } catch (e) {
    if (/HTTP 404/.test((e as Error).message)) return keep("");
    console.warn("[PIT] INPI index:", (e as Error).message, body ? "(copy used)" : "");
    return body;
  }
}

let regs: { last: number; value: BrRegistrations } | null = null;
/** ANVISA's reference products and form codes (scripts/anvisa-registrations.py, same weekly job). */
export async function getBrRegistrations(): Promise<BrRegistrations | null> {
  const m = await getInpiMeta();
  if (!m) return null;
  if (regs?.last === m.last) return regs.value;
  const body = await file("anvisa/registrations.json", m.last);
  if (!body) return null;
  regs = { last: m.last, value: JSON.parse(body) as BrRegistrations };
  return regs.value;
}

/** Each entry of a file is one line, `"KEY":{…},` — found without parsing the whole file. */
export function entryOf<T>(body: string, key: string): T | null {
  const at = body.indexOf(`\n"${key}":`);
  if (at < 0) return null;
  const end = body.indexOf("\n", at + 1);
  return JSON.parse(body.slice(at + key.length + 4, end).replace(/,\s*$/, "")) as T;
}

/** File of an application: kind and year, as in scripts/inpi-gazette.py. */
export const fileOf = (key: string) => `app/${/^BR\d/.test(key) ? key.slice(2, 8) : key.slice(2, 6)}.json`;

/** Index entries for a family: its Brazilian members, the national phases of its PCT publications, divisionals and parents. */
export async function loadInpi(fam: PatentFamily): Promise<InpiData | null> {
  const m = await getInpiMeta();
  if (!m) return null;
  const want = inpiWanted(fam);
  const byWo = new Map<string, string[]>();
  await Promise.all(
    want.wo.map(async (wo) => {
      const body = await file(`wo/${wo.slice(0, 4)}.json`, m.last);
      const apps = body ? entryOf<string[]>(body, wo) : null;
      if (apps) byWo.set(wo, apps);
    }),
  );
  const records = new Map<string, InpiRecord>();
  let todo = [...new Set([...want.br, ...[...byWo.values()].flat()])];
  const seen = new Set<string>();
  for (let round = 0; todo.length && round < 5; round++) {
    todo.forEach((k) => seen.add(k));
    const found = await Promise.all(
      todo.map(async (k) => {
        const body = await file(fileOf(k), m.last);
        const rec = body ? entryOf<InpiRecord>(body, k) : null;
        if (rec) records.set(k, rec);
        return rec;
      }),
    );
    todo = [...new Set(found.flatMap((r) => (r ? [...(r.d ?? []), ...(r.p ? [r.p] : [])] : [])))].filter((k) => !seen.has(k));
  }
  return { meta: m, records, byWo };
}

/**
 * The family with everything PIT knows about Brazil: INPI's records, then the national phases WIPO
 * reported for applications INPI's index does not hold. When the index cannot be read the EPO's
 * data is used as it is.
 */
export async function withBrazil(fam: PatentFamily): Promise<PatentFamily> {
  let out = fam;
  try {
    const data = await loadInpi(fam);
    if (data) out = withInpiRecords(fam, data);
  } catch (e) {
    console.warn("[PIT] INPI index not used", (e as Error).message);
  }
  for (const wo of fam.members.filter((m) => m.publication.country === "WO"))
    out = withReportedPhases(out, [wo], ["BR"], (m) => relationOf(m, [wo]) === "direct");
  return out;
}
