import "server-only";

/**
 * Brute-force protection for the login: per client IP and per user name, at
 * most 5 failed attempts in 15 minutes, then locked until the oldest failure
 * leaves the window. In memory per server instance; scrypt also makes every
 * guess slow.
 */
const WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILURES = 5;
const failures = new Map<string, number[]>();

function recent(key: string, now: number) {
  const list = (failures.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length) failures.set(key, list);
  else failures.delete(key);
  return list;
}

/** Seconds until another attempt is allowed, or 0. */
export function lockedFor(keys: string[], now = Date.now()): number {
  let wait = 0;
  for (const k of keys) {
    const list = recent(k, now);
    if (list.length >= MAX_FAILURES) wait = Math.max(wait, Math.ceil((list[0] + WINDOW_MS - now) / 1000));
  }
  return wait;
}

export function recordFailure(keys: string[], now = Date.now()) {
  if (failures.size > 5000) failures.clear(); // memory bound
  for (const k of keys) failures.set(k, [...recent(k, now), now]);
}

export function clearFailures(keys: string[]) {
  for (const k of keys) failures.delete(k);
}

export function resetLimiter() {
  failures.clear();
}
