import "server-only";
import { opsGet } from "../epo/client";
import { readRaw, writeRaw } from "../library/store";
import { SOURCES, type SourceDef } from "./registry";

/** One real check of a source: what was asked, what came back. */
export interface HealthResult {
  id: string;
  ok: boolean;
  status: number | null;
  ms: number;
  bytes: number;
  detail: string;
  at: string;
}

/** Stored snapshot: the latest result per source and its last success (never deleted by a failure). */
export interface HealthSnapshot {
  updatedAt: string;
  sources: Record<string, { last: HealthResult; lastOk: string | null; failures: number }>;
}

const FILE = "source-health.json";

async function checkOne(s: SourceDef): Promise<HealthResult> {
  const at = new Date().toISOString();
  const t = Date.now();
  if (s.id === "epo-ops") {
    try {
      const r = await opsGet("/rest-services/published-data/publication/epodoc/EP1000000/biblio");
      const ok = r.status === 200 && /exchange-document/.test(r.body);
      return { id: s.id, ok, status: r.status, ms: Date.now() - t, bytes: r.body.length, detail: ok ? "bibliographic data of EP1000000 read" : "unexpected answer", at };
    } catch (e) {
      return { id: s.id, ok: false, status: null, ms: Date.now() - t, bytes: 0, detail: (e as Error).message.slice(0, 200), at };
    }
  }
  if (s.id === "us-uspto-odp") {
    const key = process.env.USPTO_API_KEY?.trim();
    if (!key) return { id: s.id, ok: false, status: null, ms: 0, bytes: 0, detail: "USPTO_API_KEY not set", at };
    try {
      const r = await fetch("https://api.uspto.gov/api/v1/patent/applications/16774666", { headers: { "X-API-KEY": key, Accept: "application/json" }, cache: "no-store" });
      const body = await r.text();
      const ok = r.ok && /applicationMetaData/.test(body);
      return { id: s.id, ok, status: r.status, ms: Date.now() - t, bytes: body.length, detail: ok ? "application 16774666 read" : `HTTP ${r.status}: expected fields not found`, at };
    } catch (e) {
      return { id: s.id, ok: false, status: null, ms: Date.now() - t, bytes: 0, detail: (e as Error).message.slice(0, 200), at };
    }
  }
  if (!s.check) return { id: s.id, ok: false, status: null, ms: 0, bytes: 0, detail: "no automated check (not connected)", at };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30_000);
  try {
    const res = await fetch(s.check.url, { signal: ctrl.signal, cache: "no-store", headers: { "User-Agent": "Mozilla/5.0 (PIT source health check)" } });
    const buf = new Uint8Array(await res.arrayBuffer());
    const text = s.check.expect instanceof RegExp ? new TextDecoder().decode(buf) : "";
    const ok =
      res.ok &&
      (s.check.expect === "pdf"
        ? new TextDecoder().decode(buf.slice(0, 5)) === "%PDF-"
        : s.check.expect === "bytes>100000"
          ? buf.byteLength > 100_000
          : s.check.expect.test(text));
    return { id: s.id, ok, status: res.status, ms: Date.now() - t, bytes: buf.byteLength, detail: ok ? "expected content found" : `HTTP ${res.status}: expected content not found`, at };
  } catch (e) {
    return { id: s.id, ok: false, status: null, ms: Date.now() - t, bytes: 0, detail: `${(e as Error).name}: ${(e as Error).message}`.slice(0, 200), at };
  } finally {
    clearTimeout(timer);
  }
}

export async function readHealth(): Promise<HealthSnapshot | null> {
  try {
    const raw = await readRaw(FILE);
    return raw ? (JSON.parse(raw) as HealthSnapshot) : null;
  } catch {
    return null;
  }
}

/** Checks every source (a few at a time) and stores the snapshot; earlier successes are kept. */
export async function runHealthChecks(): Promise<HealthSnapshot> {
  const prev = (await readHealth()) ?? { updatedAt: "", sources: {} };
  const results: HealthResult[] = [];
  let next = 0;
  const list = SOURCES.filter((s) => s.check || s.id === "epo-ops" || s.id === "us-uspto-odp");
  async function worker() {
    while (next < list.length) results.push(await checkOne(list[next++]));
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  const snap: HealthSnapshot = { updatedAt: new Date().toISOString(), sources: { ...prev.sources } };
  for (const r of results) {
    const old = prev.sources[r.id];
    snap.sources[r.id] = { last: r, lastOk: r.ok ? r.at : (old?.lastOk ?? null), failures: r.ok ? 0 : (old?.failures ?? 0) + 1 };
  }
  await writeRaw(FILE, JSON.stringify(snap)).catch((e) => console.warn("[PIT] health snapshot not stored", (e as Error).message));
  return snap;
}
