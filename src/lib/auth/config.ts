/**
 * Sign-in configuration (server-side environment variables only):
 *   PIT_AUTH_USER          user name
 *   PIT_AUTH_PASSWORD_HASH scrypt hash of the password (never the password itself)
 *   PIT_SESSION_SECRET     ≥ 32 random characters for signing session cookies
 * Missing values keep the site closed (fail closed).
 */
import { sessionSecret } from "./session";

/** "__Host-" cookies must be Secure, host-only and Path=/ — enforced by the browser. Plain name outside production (http://localhost). */
export function sessionCookieName(): string {
  return process.env.NODE_ENV === "production" ? "__Host-pit_session" : "pit_session";
}

export function authConfig(): { user: string; hash: string; secret: string } | null {
  const user = process.env.PIT_AUTH_USER?.trim();
  const hash = process.env.PIT_AUTH_PASSWORD_HASH?.trim();
  const secret = sessionSecret();
  return user && hash && secret ? { user, hash, secret } : null;
}

/** Same-origin check for state-changing requests (login, logout). */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") !== "cross-site";
  try {
    return new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
  } catch {
    return false;
  }
}

/** A post-login destination inside this site only (no open redirects). */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\") || next.startsWith("/login")) return "/";
  return next.slice(0, 2048);
}
