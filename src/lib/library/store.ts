import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { get, put } from "@vercel/blob";
import type { Library } from "./model";
import { mergeDuplicatePatents, parsePatentLine, splitTitle } from "./parse";

/** Re-reads titles and note lines, so reading improvements apply without a new upload. */
export function reparse(lib: Library): Library {
  for (const r of lib.records) {
    const t = splitTitle(r.title);
    r.ingredients = t.ingredients;
    r.aliases = t.aliases;
    r.patents = mergeDuplicatePatents(
      r.patents.map((p) => {
        if (!p.line || p.lines) return p;
        const key = p.ep ?? p.wo ?? p.tr;
        return parsePatentLine(p.line).find((q) => (q.ep ?? q.wo ?? q.tr) === key) ?? p;
      }),
    );
  }
  return lib;
}

/**
 * Where the drug library is kept:
 *  - Vercel Blob, private store (BLOB_READ_WRITE_TOKEN set by connecting a
 *    Blob store to the project). Private blobs are only readable with the
 *    store token, i.e. through this server.
 *  - Local file .data/library.json during development (git-ignored).
 * The previous version is kept next to the current one.
 */
const CURRENT = "pit-library/library.json";
const PREVIOUS = "pit-library/library.previous.json";

export type StorageMode = "blob" | "file" | null;

/**
 * Vercel Blob credentials. Connecting a store adds either a read-write token
 * (BLOB_READ_WRITE_TOKEN) or a store id for OIDC sign-in (BLOB_STORE_ID; the
 * token then comes from Vercel at run time). A custom prefix chosen when
 * connecting (e.g. PIT_LIBRARY_READ_WRITE_TOKEN) is recognised as well.
 */
export function blobAuth(): { token: string } | { storeId: string } | null {
  const env = process.env;
  const token =
    env.BLOB_READ_WRITE_TOKEN?.trim() ||
    Object.entries(env).find(([k, v]) => /_READ_WRITE_TOKEN$/.test(k) && v?.trim().startsWith("vercel_blob_rw_"))?.[1]?.trim();
  if (token) return { token };
  const storeId =
    env.BLOB_STORE_ID?.trim() || Object.entries(env).find(([k, v]) => /_STORE_ID$/.test(k) && /^store_/i.test(v?.trim() ?? ""))?.[1]?.trim();
  if (storeId) return { storeId };
  return null;
}

export function storageMode(): StorageMode {
  if (blobAuth()) return "blob";
  if (process.env.NODE_ENV !== "production") return "file";
  return null;
}

/** Why the library cannot be stored (names only, never values). */
export function storageProblem(): string | null {
  if (storageMode()) return null;
  return "No Vercel Blob store is connected to this project (BLOB_READ_WRITE_TOKEN or BLOB_STORE_ID not found).";
}

const localPath = (name: string) => path.join(process.env.PIT_LIBRARY_DIR || path.join(process.cwd(), ".data"), path.basename(name));

let cache: { at: number; lib: Library | null } | null = null;
const CACHE_MS = 30_000;

export async function readRaw(name: string): Promise<string | null> {
  const mode = storageMode();
  if (mode === "blob") {
    const res = await get(name, { access: "private", useCache: false, ...blobAuth() });
    if (!res || res.statusCode !== 200) return null;
    return await new Response(res.stream).text();
  }
  if (mode === "file") {
    try {
      return await fs.readFile(localPath(name), "utf8");
    } catch {
      return null;
    }
  }
  return null;
}

export async function writeRaw(name: string, body: string): Promise<void> {
  const mode = storageMode();
  if (mode === "blob") {
    await put(name, body, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
      cacheControlMaxAge: 60,
      ...blobAuth(),
    });
    return;
  }
  if (mode === "file") {
    await fs.mkdir(path.dirname(localPath(name)), { recursive: true });
    await fs.writeFile(localPath(name), body, "utf8");
    return;
  }
  throw new Error("Library storage is not configured.");
}

export async function loadLibrary(): Promise<Library | null> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.lib;
  const raw = await readRaw(CURRENT);
  const lib = raw ? reparse(JSON.parse(raw) as Library) : null;
  cache = { at: Date.now(), lib };
  return lib;
}

/** Saves a new version; the current one becomes the previous version. */
export async function saveLibrary(lib: Library): Promise<void> {
  const current = await readRaw(CURRENT);
  if (current) await writeRaw(PREVIOUS, current);
  await writeRaw(CURRENT, JSON.stringify(lib));
  cache = { at: Date.now(), lib };
}

/** Test helper. */
export function clearLibraryCache() {
  cache = null;
}
