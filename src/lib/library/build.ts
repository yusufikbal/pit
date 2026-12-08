import type { Library, LibraryRecord } from "./model";
import { parseLibraryRows } from "./parse";
import { readXlsx, XlsxError } from "./xlsx";

export interface LibraryDiff {
  added: string[];
  removed: string[];
  changed: string[];
}

export interface BuildResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  library: Library | null;
  diff: LibraryDiff | null;
}

const MAX_BYTES = 4 * 1024 * 1024;

/** Comparable content of a record (row number and id excluded). */
function signature(r: LibraryRecord): string {
  return JSON.stringify([r.tr, r.eu, r.earliestLaunch.raw, r.notes, r.reportTypes, r.reportDate]);
}

export function diffLibraries(prev: LibraryRecord[], next: LibraryRecord[]): LibraryDiff {
  const key = (r: LibraryRecord) => r.title.trim().toLowerCase();
  const group = (rs: LibraryRecord[]) => {
    const m = new Map<string, string[]>();
    for (const r of rs) m.set(key(r), [...(m.get(key(r)) ?? []), signature(r)]);
    return m;
  };
  const a = group(prev);
  const b = group(next);
  const title = new Map([...prev, ...next].map((r) => [key(r), r.title]));
  const added = [...b.keys()].filter((k) => !a.has(k));
  const removed = [...a.keys()].filter((k) => !b.has(k));
  const changed = [...b.keys()].filter((k) => a.has(k) && JSON.stringify([...a.get(k)!].sort()) !== JSON.stringify([...b.get(k)!].sort()));
  const t = (ks: string[]) => ks.map((k) => title.get(k) ?? k).sort((x, y) => x.localeCompare(y));
  return { added: t(added), removed: t(removed), changed: t(changed) };
}

/** Excel file → library (validated), with the difference to the current library. */
export function buildLibrary(
  bytes: Uint8Array,
  info: { fileName: string; user: string; now?: Date },
  current: Library | null,
): BuildResult {
  if (bytes.length > MAX_BYTES) return { ok: false, errors: ["The file is larger than 4 MB."], warnings: [], library: null, diff: null };
  let sheet;
  try {
    sheet = readXlsx(bytes);
  } catch (e) {
    const msg = e instanceof XlsxError ? e.message : "The file could not be read.";
    return { ok: false, errors: [msg], warnings: [], library: null, diff: null };
  }
  const parsed = parseLibraryRows(sheet.rows);
  if (parsed.errors.length) return { ok: false, errors: parsed.errors, warnings: parsed.warnings, library: null, diff: null };
  const library: Library = {
    meta: {
      version: (current?.meta.version ?? 0) + 1,
      updatedAt: (info.now ?? new Date()).toISOString(),
      updatedBy: info.user,
      fileName: info.fileName.slice(0, 200),
      sheetName: sheet.sheetName,
      records: parsed.records.length,
      patents: parsed.records.reduce((n, r) => n + r.patents.length, 0),
    },
    records: parsed.records,
  };
  return { ok: true, errors: [], warnings: parsed.warnings, library, diff: diffLibraries(current?.records ?? [], parsed.records) };
}
