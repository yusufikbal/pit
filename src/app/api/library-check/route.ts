import { NextResponse, type NextRequest } from "next/server";
import { sameOrigin, sessionCookieName } from "@/lib/auth/config";
import { sessionSecret, verifySession } from "@/lib/auth/session";
import { checkLibraryRecord, loadCheckReport } from "@/lib/library/checkService";
import { loadLibrary } from "@/lib/library/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };
const fail = (status: number, message: string) => NextResponse.json({ ok: false, error: { message } }, { status, headers: NO_STORE });

/** GET /api/library-check — the last check of the current library version. */
export async function GET() {
  try {
    const lib = await loadLibrary();
    return NextResponse.json({ ok: true, data: await loadCheckReport(lib) }, { headers: NO_STORE });
  } catch (e) {
    console.error("[PIT] library check report", e);
    return fail(502, (e as Error).message);
  }
}

/** POST /api/library-check { title } — checks one record against official data and keeps the result. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail(403, "Request not allowed.");
  const secret = sessionSecret();
  const session = secret ? await verifySession(req.cookies.get(sessionCookieName())?.value, secret) : null;
  if (!session) return fail(401, "Sign in to run the library check.");
  let title = "";
  try {
    title = String(((await req.json()) as { title?: unknown }).title ?? "");
  } catch {
    return fail(400, "No record given.");
  }
  try {
    const lib = await loadLibrary();
    const r = lib?.records.find((x) => x.title === title);
    if (!lib || !r) return fail(404, "No such record in the library.");
    return NextResponse.json({ ok: true, data: await checkLibraryRecord(lib, r) }, { headers: NO_STORE });
  } catch (e) {
    console.error("[PIT] library check", e);
    return fail(502, (e as Error).message);
  }
}
