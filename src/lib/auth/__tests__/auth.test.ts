import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { safeNext } from "../config";
import { resetLimiter } from "../loginLimiter";
import { hashPassword, safeEqual, verifyPassword } from "../password";
import { signSession, verifySession } from "../session";

const SECRET = "test-secret-0123456789-abcdefghijklmnopqrstuvwxyz";
const PASSWORD = "correct horse battery staple";
let HASH = "";

beforeAll(async () => {
  HASH = await hashPassword(PASSWORD, { N: 2 ** 14, r: 8, p: 1 });
});

beforeEach(() => {
  process.env.PIT_AUTH_USER = "ertem";
  process.env.PIT_AUTH_PASSWORD_HASH = HASH;
  process.env.PIT_SESSION_SECRET = SECRET;
  // The closed site (the temporary public access is switched off here; tested on its own below).
  process.env.PIT_PUBLIC_ACCESS = "0";
  resetLimiter();
});

describe("password hashing (scrypt)", () => {
  it("verifies the right password only", async () => {
    expect(HASH).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(await verifyPassword(PASSWORD, HASH)).toBe(true);
    expect(await verifyPassword("wrong", HASH)).toBe(false);
    expect(await verifyPassword(PASSWORD, "plain-text-password")).toBe(false);
    expect(await verifyPassword(PASSWORD, HASH.replace("$16384$", "$2$"))).toBe(false); // weak parameters refused
  });

  it("salts every hash", async () => {
    expect(await hashPassword("x", { N: 2 ** 14, r: 8, p: 1 })).not.toBe(await hashPassword("x", { N: 2 ** 14, r: 8, p: 1 }));
  });

  it("compares user names in constant time", () => {
    expect(safeEqual("ertem", "ertem")).toBe(true);
    expect(safeEqual("ertem", "Ertem")).toBe(false);
    expect(safeEqual("ertem", "ertemx")).toBe(false);
  });
});

describe("session tokens", () => {
  const now = 1_800_000_000;
  it("accepts a valid token and rejects tampering, another secret, expiry and another user", async () => {
    const t = await signSession({ u: "ertem", iat: now, exp: now + 60 }, SECRET);
    expect(await verifySession(t, SECRET, now)).toMatchObject({ u: "ertem" });
    const [body, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ u: "ertem", iat: now, exp: now + 999999 })).toString("base64url");
    expect(await verifySession(`${forged}.${sig}`, SECRET, now)).toBeNull();
    expect(await verifySession(`${body}.${sig.slice(0, -2)}AA`, SECRET, now)).toBeNull();
    expect(await verifySession(t, "another-secret-0123456789-abcdefghijklmnop", now)).toBeNull();
    expect(await verifySession(t, SECRET, now + 61)).toBeNull();
    process.env.PIT_AUTH_USER = "someone-else";
    expect(await verifySession(t, SECRET, now)).toBeNull();
    expect(await verifySession("garbage", SECRET, now)).toBeNull();
    expect(await verifySession(undefined, SECRET, now)).toBeNull();
  });
});

describe("safeNext (no open redirects)", () => {
  it.each([
    ["/?latin=EP1", "/?latin=EP1"],
    ["https://evil.example", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["/login", "/"],
    [null, "/"],
  ])("%s → %s", (input, out) => {
    expect(safeNext(input)).toBe(out);
  });
});

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new NextRequest("http://pit.test/api/auth/login", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json", host: "pit.test", origin: "http://pit.test", "x-forwarded-for": "203.0.113.7", ...headers },
  });

describe("POST /api/auth/login", () => {
  it("signs in with the right credentials and sets an HttpOnly session cookie", async () => {
    const { POST } = await import("../../../app/api/auth/login/route");
    const res = await POST(post({ username: "ertem", password: PASSWORD, remember: true }));
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^pit_session=[^;]+/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Max-Age=2592000/);
    const token = /pit_session=([^;]+)/.exec(cookie)![1];
    expect(await verifySession(token, SECRET)).toMatchObject({ u: "ertem" });
  });

  it("without 'remember me' the cookie is a browser-session cookie", async () => {
    const { POST } = await import("../../../app/api/auth/login/route");
    const res = await POST(post({ username: "ertem", password: PASSWORD, remember: false }));
    expect(res.headers.get("set-cookie")).not.toMatch(/Max-Age/i);
  });

  it("refuses wrong credentials with the same message, and locks after 5 failures", async () => {
    const { POST } = await import("../../../app/api/auth/login/route");
    const wrongPass = await POST(post({ username: "ertem", password: "nope" }));
    const wrongUser = await POST(post({ username: "admin", password: PASSWORD }));
    expect(wrongPass.status).toBe(401);
    expect(wrongUser.status).toBe(401);
    expect((await wrongPass.json()).error).toBe((await wrongUser.json()).error);
    expect(wrongPass.headers.get("set-cookie")).toBeNull();
    for (let i = 0; i < 3; i++) await POST(post({ username: "ertem", password: "nope" }));
    const locked = await POST(post({ username: "ertem", password: PASSWORD }));
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get("retry-after"))).toBeGreaterThan(0);
  }, 20000);

  it("refuses cross-site requests and stays closed without configuration", async () => {
    const { POST } = await import("../../../app/api/auth/login/route");
    expect((await POST(post({ username: "ertem", password: PASSWORD }, { origin: "https://evil.example" }))).status).toBe(403);
    delete process.env.PIT_SESSION_SECRET;
    expect((await POST(post({ username: "ertem", password: PASSWORD }))).status).toBe(503);
  });
});

describe("middleware", () => {
  const req = (path: string, cookie?: string) =>
    new NextRequest(`http://pit.test${path}`, { headers: cookie ? { cookie: `pit_session=${cookie}` } : {} });

  it("redirects pages to /login and answers 401 for the API without a session", async () => {
    const { middleware } = await import("../../../middleware");
    const page = await middleware(req("/?latin=EP2922553"));
    expect(page.status).toBe(307);
    expect(page.headers.get("location")).toBe("http://pit.test/login?next=%2F%3Flatin%3DEP2922553");
    const api = await middleware(req("/api/patent?number=EP1"));
    expect(api.status).toBe(401);
    expect((await api.json()).error.code).toBe("AUTH_REQUIRED");
    expect((await middleware(req("/login"))).headers.get("x-middleware-next")).toBe("1");
  });

  it("lets a valid session through, and sends a signed-in user away from /login", async () => {
    const { middleware } = await import("../../../middleware");
    const now = Math.floor(Date.now() / 1000);
    const token = await signSession({ u: "ertem", iat: now, exp: now + 3600 }, SECRET);
    const ok = await middleware(req("/api/patent?number=EP1", token));
    expect(ok.headers.get("x-middleware-next")).toBe("1");
    expect(ok.headers.get("cache-control")).toBe("private, no-store");
    const login = await middleware(req("/login", token));
    expect(login.status).toBe(307);
    expect(login.headers.get("location")).toBe("http://pit.test/");
    expect((await middleware(req("/", "forged.token"))).status).toBe(307);
  });

  it("keeps everything closed when the secret is missing", async () => {
    const { middleware } = await import("../../../middleware");
    const now = Math.floor(Date.now() / 1000);
    const token = await signSession({ u: "ertem", iat: now, exp: now + 3600 }, SECRET);
    delete process.env.PIT_SESSION_SECRET;
    expect((await middleware(req("/", token))).status).toBe(307);
  });
});

describe("temporary public access", () => {
  const req = (path: string, method = "GET") => new NextRequest(`http://pit.test${path}`, { method });

  it("lets visitors read pages and the API, not indexed", async () => {
    delete process.env.PIT_PUBLIC_ACCESS;
    const { middleware } = await import("../../../middleware");
    for (const path of ["/", "/uploads", "/api/library"]) {
      const res = await middleware(req(path));
      expect(res.headers.get("x-middleware-next")).toBe("1");
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    }
  });

  it("/login leads visitors on to the site; ?signin=1 still shows the sign-in page", async () => {
    delete process.env.PIT_PUBLIC_ACCESS;
    const { middleware } = await import("../../../middleware");
    const old = await middleware(req("/login?next=%2Fuploads"));
    expect(old.status).toBe(307);
    expect(old.headers.get("location")).toBe("http://pit.test/uploads");
    expect((await middleware(req("/login"))).headers.get("location")).toBe("http://pit.test/");
    expect((await middleware(req("/login?signin=1&next=%2Fuploads"))).headers.get("x-middleware-next")).toBe("1");
  });

  it("PIT_PUBLIC_ACCESS=0 closes it again", async () => {
    process.env.PIT_PUBLIC_ACCESS = "0";
    const { middleware } = await import("../../../middleware");
    expect((await middleware(req("/"))).status).toBe(307);
    expect((await middleware(req("/api/library"))).status).toBe(401);
  });
});

describe("authConfigProblems", () => {
  it("names what is missing or malformed, never the values", async () => {
    const { authConfigProblems } = await import("../config");
    expect(authConfigProblems()).toEqual([]);
    process.env.PIT_AUTH_PASSWORD_HASH = '"scrypt$1$2"';
    process.env.PIT_SESSION_SECRET = "xyzw";
    delete process.env.PIT_AUTH_USER;
    const p = authConfigProblems();
    expect(p).toEqual([
      "PIT_AUTH_USER is not set",
      "PIT_AUTH_PASSWORD_HASH has an unexpected format (paste it without quotes or spaces)",
      "PIT_SESSION_SECRET is shorter than 32 characters",
    ]);
    expect(p.join(" ")).not.toContain("xyzw");
  });
});
