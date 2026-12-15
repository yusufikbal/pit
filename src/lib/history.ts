/**
 * Per-browser history of patents looked up (Live / Demo) or entered manually,
 * and storage of manual cases. Stored in localStorage only — nothing is sent
 * to a server. Every access is guarded: storage may be unavailable.
 */
import type { LegalStatusCode } from "./types";
import type { ManualCase } from "./manual/model";

export type HistorySource = "live" | "demo" | "manual" | "drug";

export interface HistoryEntry {
  /** Unique per (source, number). */
  key: string;
  source: HistorySource;
  number: string;
  title: string | null;
  statusCode: LegalStatusCode | null;
  statusLabel: string | null;
  savedAt: string; // ISO timestamp
}

const HISTORY_KEY = "pit.history.v1";
const CASES_KEY = "pit.manual.cases.v1";
const LEGACY_DRAFT_KEY = "pit.manual.v1";
const MAX_HISTORY = 50;

export const HISTORY_EVENT = "pit-history-changed";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new Event(HISTORY_EVENT));
  } catch {
    /* storage unavailable or full */
  }
}

export function historyKey(source: HistorySource, number: string) {
  return `${source}:${number.replace(/\s/g, "").toUpperCase()}`;
}

export function loadHistory(): HistoryEntry[] {
  const list = read<HistoryEntry[]>(HISTORY_KEY, []);
  return Array.isArray(list) ? list.sort((a, b) => b.savedAt.localeCompare(a.savedAt)) : [];
}

export function recordHistory(entry: Omit<HistoryEntry, "key" | "savedAt"> & { key?: string }) {
  const key = entry.key ?? historyKey(entry.source, entry.number);
  const list = loadHistory().filter((e) => e.key !== key);
  list.unshift({ ...entry, key, savedAt: new Date().toISOString() });
  write(HISTORY_KEY, list.slice(0, MAX_HISTORY));
}

export function removeHistory(key: string) {
  write(
    HISTORY_KEY,
    loadHistory().filter((e) => e.key !== key),
  );
  if (key.startsWith("manual:")) deleteManualCase(key);
}

// ── Manual cases ──────────────────────────────────────────────────────────

type CaseStore = Record<string, ManualCase>;

function loadCases(): CaseStore {
  const store = read<CaseStore>(CASES_KEY, {});
  // Migrate the single draft of the previous version.
  const legacy = read<ManualCase | null>(LEGACY_DRAFT_KEY, null);
  if (legacy && Array.isArray(legacy.oppositions)) {
    const key = manualCaseKey(legacy);
    if (!store[key]) store[key] = legacy;
    try {
      window.localStorage.removeItem(LEGACY_DRAFT_KEY);
      window.localStorage.setItem(CASES_KEY, JSON.stringify(store));
    } catch {
      /* ignore */
    }
  }
  return store;
}

export function manualCaseKey(c: ManualCase, fallbackId?: string): string {
  const n = c.publicationNumber.replace(/\s/g, "").toUpperCase();
  return historyKey("manual", n || fallbackId || "UNTITLED");
}

export function loadManualCase(key: string): ManualCase | null {
  return loadCases()[key] ?? null;
}

export function saveManualCase(key: string, c: ManualCase) {
  const store = loadCases();
  store[key] = c;
  try {
    window.localStorage.setItem(CASES_KEY, JSON.stringify(store));
  } catch {
    /* ignore */
  }
}

export function deleteManualCase(key: string) {
  const store = loadCases();
  delete store[key];
  try {
    window.localStorage.setItem(CASES_KEY, JSON.stringify(store));
  } catch {
    /* ignore */
  }
}

/** Makes sure legacy drafts appear in the history list. */
export function migrateLegacyDraft() {
  const store = loadCases();
  const hist = loadHistory();
  for (const [key, c] of Object.entries(store)) {
    if (!hist.some((h) => h.key === key) && (c.publicationNumber || c.grantDate)) {
      recordHistory({ key, source: "manual", number: c.publicationNumber || "Untitled case", title: c.title || null, statusCode: null, statusLabel: null });
    }
  }
}
