import { NextResponse, type NextRequest } from "next/server";
import { sameOrigin, sessionCookieName } from "@/lib/auth/config";
import { sessionSecret, verifySession } from "@/lib/auth/session";
import { storageMode, storageProblem } from "@/lib/library/store";
import { refreshPatentRegister } from "@/lib/canada/patentRegisterFetch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST /api/hc-patents/refresh — download Patent.zip from Health Canada now and save it. */
export async function POST(req: NextRequest) {
  const fail = (status: number, message: string) => NextResponse.json({ ok: false, error: { message } }, { status, headers: { "Cache-Control": "no-store" } });
  if (!sameOrigin(req)) return fail(403, "Request not allowed.");
  const secret = sessionSecret();
  const session = secret ? await verifySession(req.cookies.get(sessionCookieName())?.value, secret) : null;
  if (!session) return fail(401, "Sign in first.");
  if (!storageMode()) return fail(503, storageProblem() ?? "Storage is not set up on this server.");
  try {
    const meta = await refreshPatentRegister(`${session.u} (downloaded from Health Canada)`);
    return NextResponse.json({ ok: true, data: meta }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[PIT] Patent Register download", e);
    return fail(502, `Patent.zip could not be downloaded or read: ${(e as Error).message}`);
  }
}
