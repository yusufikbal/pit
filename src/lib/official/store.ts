import "server-only";
import { readRaw, writeRaw } from "../library/store";
import type { SourceAdapter } from "./adapters";
import { diffRecords, mergeRecords, type ParsedFile } from "./importer";
import type { ImportRun, OfficialDataset, RecordChange } from "./model";

/**
 * Official datasets in PIT's storage (Vercel Blob): per source the current dataset, the previous
 * one, the history of imports / syncs (failures too), a log of record changes (earlier values are
 * kept) and the raw rows of each imported file.
 */
const base = (a: SourceAdapter) => `official/${a.country}/${a.id}`;
const CACHE_MS = 60_000;
const cache = new Map<string, { at: number; data: OfficialDataset | null }>();

async function readJson<T>(name: string): Promise<T | null> {
  const raw = await readRaw(name).catch(() => null);
  return raw ? (JSON.parse(raw) as T) : null;
}

export async function loadDataset(a: SourceAdapter): Promise<OfficialDataset | null> {
  const key = base(a);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const data = await readJson<OfficialDataset>(`${key}/current.json`);
  cache.set(key, { at: Date.now(), data });
  return data;
}

export async function loadHistory(a: SourceAdapter): Promise<ImportRun[]> {
  return (await readJson<ImportRun[]>(`${base(a)}/history.json`)) ?? [];
}

export async function loadChanges(a: SourceAdapter): Promise<RecordChange[]> {
  return (await readJson<RecordChange[]>(`${base(a)}/changes.json`)) ?? [];
}

async function addRun(a: SourceAdapter, run: ImportRun) {
  const runs = await loadHistory(a);
  await writeRaw(`${base(a)}/history.json`, JSON.stringify([run, ...runs].slice(0, 200)));
}

export async function recordFailure(a: SourceAdapter, run: Omit<ImportRun, "ok">) {
  await addRun(a, { ...run, ok: false }).catch(() => undefined);
}

export interface Preview {
  mode: "replace" | "merge";
  records: number;
  current: number;
  diff: ReturnType<typeof diffRecords> & { duplicates: number };
  /** A full replacement that would drop many records: must be confirmed. */
  dropWarning: string | null;
  /** Columns different from the last import (schema change). */
  schemaChange: { added: string[]; missing: string[] } | null;
}

export function preview(a: SourceAdapter, current: OfficialDataset | null, parsed: ParsedFile, mode: "replace" | "merge"): Preview {
  const cur = current?.records ?? [];
  const diff = { ...diffRecords(cur, parsed.records, mode), duplicates: parsed.duplicates };
  const dropWarning =
    mode === "replace" && cur.length >= 100 && parsed.records.length < cur.length * a.dropGuard
      ? `This file has ${parsed.records.length} records, the current dataset ${cur.length}. A replacement would remove ${diff.removed}. If the file is a filtered export, import it as a partial file (merge).`
      : null;
  const prev = current?.meta.columns ?? [];
  const schemaChange = prev.length
    ? { added: parsed.columns.filter((c) => c && !prev.includes(c)), missing: prev.filter((c) => c && !parsed.columns.includes(c)) }
    : null;
  return {
    mode,
    records: parsed.records.length,
    current: cur.length,
    diff,
    dropWarning,
    schemaChange: schemaChange && (schemaChange.added.length || schemaChange.missing.length) ? schemaChange : null,
  };
}

/** Saves an import: previous dataset kept, changes logged with earlier values, raw rows stored. */
export async function publish(
  a: SourceAdapter,
  parsed: ParsedFile,
  opts: { mode: "replace" | "merge"; by: string; file: string; fileHash: string; confirmDrop: boolean; now: string },
): Promise<{ dataset: OfficialDataset; run: ImportRun }> {
  const current = await loadDataset(a);
  const p = preview(a, current, parsed, opts.mode);
  if (p.dropWarning && !opts.confirmDrop) throw new Error(p.dropWarning);
  const records = mergeRecords(current?.records ?? [], parsed.records, opts.mode);
  const dataset: OfficialDataset = {
    meta: { country_code: a.country, source_id: a.id, updatedAt: opts.now, updatedBy: opts.by, file: opts.file, records: records.length, columns: parsed.columns },
    records,
  };
  const before = new Map((current?.records ?? []).map((r) => [r.internal_id, r]));
  const changes: RecordChange[] = [
    ...p.diff.addedIds.map((id) => ({ at: opts.now, internal_id: id, kind: "added" as const, before: null })),
    ...p.diff.changedIds.map((id) => ({ at: opts.now, internal_id: id, kind: "changed" as const, before: before.get(id) ?? null })),
    ...p.diff.removedIds.map((id) => ({ at: opts.now, internal_id: id, kind: "removed" as const, before: before.get(id) ?? null })),
  ];
  const stamp = opts.now.replace(/[:.]/g, "-");
  await writeRaw(`${base(a)}/raw/${stamp}.json`, JSON.stringify({ file: opts.file, fileHash: opts.fileHash, importedAt: opts.now, by: opts.by, rows: parsed.rows }));
  if (current) await writeRaw(`${base(a)}/previous.json`, JSON.stringify(current));
  await writeRaw(`${base(a)}/current.json`, JSON.stringify(dataset));
  if (changes.length) {
    const log = await loadChanges(a);
    await writeRaw(`${base(a)}/changes.json`, JSON.stringify([...changes, ...log].slice(0, 20000)));
  }
  const run: ImportRun = {
    at: opts.now,
    by: opts.by,
    method: "import",
    file: opts.file,
    ok: true,
    records: records.length,
    diff: { added: p.diff.added, changed: p.diff.changed, unchanged: p.diff.unchanged, removed: p.diff.removed, duplicates: p.diff.duplicates },
    errors: parsed.issues.length,
    message: opts.mode === "merge" ? "Partial file merged" : "Full replacement",
    fileHash: opts.fileHash,
  };
  await addRun(a, run);
  cache.set(base(a), { at: Date.now(), data: dataset });
  return { dataset, run };
}
