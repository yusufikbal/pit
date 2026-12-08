import { NextResponse, type NextRequest } from "next/server";
import { sameOrigin, sessionCookieName } from "@/lib/auth/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/auth/logout → removes the session cookie. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ ok: false }, { status: 403 });
  const res = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  res.cookies.set(sessionCookieName(), "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
