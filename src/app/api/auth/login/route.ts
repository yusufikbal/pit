import { NextResponse, type NextRequest } from "next/server";
import { acceptedUsers, authConfig, sameOrigin, sessionCookieName } from "@/lib/auth/config";
import { clearFailures, lockedFor, recordFailure } from "@/lib/auth/loginLimiter";
import { safeEqual, verifyPassword } from "@/lib/auth/password";
import { REMEMBER_SECONDS, SESSION_SECONDS, signSession } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function fail(status: number, message: string, extra: Record<string, string> = {}) {
  return NextResponse.json({ ok: false, error: message }, { status, headers: { ...NO_STORE, ...extra } });
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** POST /api/auth/login {username, password, remember} → sets the signed session cookie. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail(403, "Request not allowed.");
  const cfg = authConfig();
  if (!cfg) return fail(503, "Sign-in is not configured on this server.");

  let body: { username?: unknown; password?: unknown; remember?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail(400, "Invalid request.");
  }
  const username = typeof body.username === "string" ? body.username.trim().slice(0, 100) : "";
  const password = typeof body.password === "string" ? body.password : "";
  const remember = body.remember === true;
  if (!username || !password || password.length > 1024) return fail(400, "Enter your user name and password.");

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
  const keys = [`ip:${ip}`, `user:${username.toLowerCase()}`];
  const wait = lockedFor(keys);
  if (wait > 0) {
    return fail(429, `Too many failed attempts. Try again in ${Math.ceil(wait / 60)} minute(s).`, { "Retry-After": String(wait) });
  }

  // Always hash, so a wrong user name takes as long as a wrong password.
  const passwordOk = await verifyPassword(password, cfg.hash);
  // User names are not case-sensitive; every accepted name is compared in constant time.
  const userOk = acceptedUsers(cfg).map((u) => safeEqual(username.toLowerCase(), u.toLowerCase())).some(Boolean);
  const ok = userOk && passwordOk;
  if (!ok) {
    recordFailure(keys);
    await pause(250 + Math.floor(Math.random() * 250));
    return fail(401, "Incorrect user name or password.");
  }
  clearFailures(keys);

  const now = Math.floor(Date.now() / 1000);
  const ttl = remember ? REMEMBER_SECONDS : SESSION_SECONDS;
  const token = await signSession({ u: username.toLowerCase(), iat: now, exp: now + ttl }, cfg.secret);
  const res = NextResponse.json({ ok: true }, { headers: NO_STORE });
  res.cookies.set(sessionCookieName(), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    // Without "remember me" the cookie ends with the browser session (and the token after 12 hours).
    ...(remember ? { maxAge: REMEMBER_SECONDS } : {}),
  });
  return res;
}
