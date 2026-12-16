/**
 * Signed session tokens (HMAC-SHA256, Web Crypto) — works in the Edge
 * middleware and in Node route handlers.
 *
 * Token: base64url(JSON payload) + "." + base64url(HMAC(secret, payload)).
 * The payload carries the user, issue and expiry times. Nothing secret is in
 * the payload; integrity comes from the signature. Rotating PIT_SESSION_SECRET
 * signs everybody out.
 */
export const SESSION_COOKIE = "pit_session";
/** "Remember me": 30 days. Otherwise a browser-session cookie whose token expires after 12 hours. */
export const REMEMBER_SECONDS = 30 * 24 * 3600;
export const SESSION_SECONDS = 12 * 3600;

export interface SessionPayload {
  u: string;
  iat: number; // seconds
  exp: number; // seconds
}

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
    const out = new Uint8Array(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** The signing secret, or null when it is missing or too short (fail closed). */
export function sessionSecret(): string | null {
  const s = process.env.PIT_SESSION_SECRET?.trim();
  return s && s.length >= 32 ? s : null;
}

async function hmacKey(secret: string) {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signSession(payload: SessionPayload, secret: string): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

/** Verifies the signature (constant time, via subtle.verify) and the expiry. Returns the payload or null. */
export async function verifySession(
  token: string | undefined | null,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<SessionPayload | null> {
  if (!token || token.length > 1024) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sigText] = parts;
  const sig = fromB64url(sigText);
  if (!sig || sig.length !== 32) return null;
  const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), sig, enc.encode(body));
  if (!ok) return null;
  const raw = fromB64url(body);
  if (!raw) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(raw)) as SessionPayload;
    if (typeof p.u !== "string" || typeof p.exp !== "number" || typeof p.iat !== "number") return null;
    if (p.exp <= nowSec || p.iat > nowSec + 60) return null;
    // Only the accepted user names keep a session ("ertem", or PIT_AUTH_USER when set); a renamed user's sessions end.
    const accepted = new Set(["ertem", process.env.PIT_AUTH_USER?.trim().toLowerCase()].filter(Boolean));
    if (!accepted.has(p.u.toLowerCase())) return null;
    return p;
  } catch {
    return null;
  }
}
