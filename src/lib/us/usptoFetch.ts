import "server-only";
import { persistent } from "../persistentCache";
import { parseUsStatus, USPTO_API, usptoSerial, type UsStatus } from "./uspto";

export const usptoEnabled = () => !!process.env.USPTO_API_KEY?.trim();

async function get(serial: string): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20_000);
  try {
    const res = await fetch(`${USPTO_API}/${serial}`, {
      signal: ctrl.signal,
      cache: "no-store",
      headers: { "X-API-KEY": process.env.USPTO_API_KEY!.trim(), Accept: "application/json" },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`USPTO HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Status of US applications (DOCDB or USPTO numbers), cached for a week; null when no key is set. */
export async function getUsStatuses(apps: string[]): Promise<Record<string, UsStatus> | null> {
  if (!usptoEnabled()) return null;
  const out: Record<string, UsStatus> = {};
  const serials = [...new Set(apps.map((a) => [a, usptoSerial(a)] as const).filter(([, s]) => !!s))].slice(0, 40);
  let next = 0;
  async function worker() {
    while (next < serials.length) {
      const [app, serial] = serials[next++];
      try {
        const body = await persistent(["uspto-app-v1", serial!], 7 * 24 * 3600, () => get(serial!));
        if (body) out[app] = parseUsStatus(app, body);
      } catch (e) {
        console.warn("[PIT] USPTO", serial, (e as Error).message);
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return out;
}
