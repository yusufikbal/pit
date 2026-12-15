import { NextResponse, type NextRequest } from "next/server";
import { publicAccess, safeNext, sessionCookieName } from "@/lib/auth/config";
import { sessionSecret, verifySession } from "@/lib/auth/session";

/**
 * Every page and API route requires a valid signed session, except the login
 * page and the login/logout endpoints. Without the sign-in configuration the
 * site stays closed. Pages redirect to /login; API routes answer 401.
 */
const PUBLIC = new Set(["/login", "/api/auth/login", "/api/auth/logout"]);

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const secret = sessionSecret();
  const session = secret ? await verifySession(req.cookies.get(sessionCookieName())?.value, secret) : null;

  if (PUBLIC.has(pathname)) {
    if (session && pathname === "/login") return NextResponse.redirect(new URL("/", req.url));
    // While the site is open, the sign-in page shows only when asked for (?signin=1): links and
    // bookmarks to /login lead visitors straight to the page they were going to.
    if (pathname === "/login" && publicAccess() && !req.nextUrl.searchParams.has("signin"))
      return NextResponse.redirect(new URL(safeNext(req.nextUrl.searchParams.get("next")), req.url));
    return NextResponse.next();
  }
  if (session) {
    const res = NextResponse.next();
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  }
  // Temporarily open to visitors (read only: every change checks the session in its own route).
  if (publicAccess()) {
    const res = NextResponse.next();
    res.headers.set("Cache-Control", "private, no-store");
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }
  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { ok: false, error: { code: "AUTH_REQUIRED", message: "Sign in to use PIT." } },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  const login = new URL("/login", req.url);
  if (pathname !== "/" || search) login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

export const config = {
  // Static build files, fonts and icons are public; everything else goes through the check.
  matcher: ["/((?!_next/static|_next/image|fonts/|icon\\.svg|favicon\\.ico|robots\\.txt).*)"],
};
