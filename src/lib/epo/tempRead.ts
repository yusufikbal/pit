/**
 * Temporary, read-only access to three EPO look-ups (legal events, Register, claims) for the library
 * check. The caller sends a random one-off key; only its SHA-256 is stored here. It stops working at
 * TEMP_READ_UNTIL, and this file, its route and the middleware line are removed after the check.
 */
export const TEMP_READ_PATH = "/api/epo-read";
/** Approved by the owner on 31.12.2026; every request is refused from this time on. */
export const TEMP_READ_UNTIL: number = Date.parse("2027-01-02T06:00:00Z");
const KEY_SHA256 = "b0999f0d4dc102b6f691ad898d077ea130ba1890b910572235a54f04d13a4801";

export async function tempReadAllowed(authorization: string | null, now = Date.now(), expected = KEY_SHA256): Promise<boolean> {
  if (now >= TEMP_READ_UNTIL) return false;
  const key = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(authorization ?? "")?.[1];
  if (!key) return false;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  const got = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  let diff = got.length ^ expected.length;
  for (let i = 0; i < expected.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

/** The only OPS requests that can be made; anything else is refused. */
export function tempReadOpsPath(kind: string | null, number: string | null): string | null {
  const n = number ?? "";
  if (kind === "legal" && /^EP\d{7}$/.test(n)) return `/rest-services/legal/publication/epodoc/${n}`;
  if (kind === "register" && /^EP\d{7}$/.test(n)) return `/rest-services/register/publication/epodoc/${n}/biblio,events,procedural-steps`;
  if (kind === "claims" && /^(EP\d{7}|WO\d{10})$/.test(n)) return `/rest-services/published-data/publication/epodoc/${n}/claims`;
  return null;
}
