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

/**
 * The site is closed: every page and API route needs a signed-in session (16.12.2026). It opens to
 * visitors only if this is set to true again AND the Vercel variable PIT_PUBLIC_ACCESS=1 is set.
 */
const PUBLIC_ACCESS = false;

export function publicAccess(): boolean {
  return PUBLIC_ACCESS && process.env.PIT_PUBLIC_ACCESS?.trim() === "1";
}

/** The sign-in user name (owner's choice, 16.12.2026). PIT_AUTH_USER may name it too. */
export const DEFAULT_USER = "ertem";

export function authConfig(): { user: string; hash: string; secret: string } | null {
  const user = process.env.PIT_AUTH_USER?.trim() || DEFAULT_USER;
  const hash = process.env.PIT_AUTH_PASSWORD_HASH?.trim();
  const secret = sessionSecret();
  return user && hash && secret ? { user, hash, secret } : null;
}

/** User names accepted at sign-in: "ertem", and PIT_AUTH_USER when it names another (same password). */
export function acceptedUsers(cfg: { user: string }): string[] {
  return [...new Set([DEFAULT_USER, cfg.user])];
}

/**
 * Which sign-in settings are missing or unusable (names only, never values),
 * so the sign-in page can say what to fix.
 */
export function authConfigProblems(): string[] {
  const problems: string[] = [];
  const hash = process.env.PIT_AUTH_PASSWORD_HASH?.trim();
  if (!hash) problems.push("PIT_AUTH_PASSWORD_HASH is not set");
  else if (!/^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/.test(hash))
    problems.push("PIT_AUTH_PASSWORD_HASH has an unexpected format (paste it without quotes or spaces)");
  const secret = process.env.PIT_SESSION_SECRET?.trim();
  if (!secret) problems.push("PIT_SESSION_SECRET is not set");
  else if (secret.length < 32) problems.push("PIT_SESSION_SECRET is shorter than 32 characters");
  return problems;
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
