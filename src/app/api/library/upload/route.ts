import { NextResponse, type NextRequest } from "next/server";
import { sameOrigin, sessionCookieName } from "@/lib/auth/config";
import { sessionSecret, verifySession } from "@/lib/auth/session";
import { buildLibrary } from "@/lib/library/build";
import { loadLibrary, saveLibrary, storageMode, storageProblem } from "@/lib/library/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const fail = (status: number, message: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ ok: false, error: { message }, ...extra }, { status, headers: NO_STORE });

/**
 * POST /api/library/upload?mode=preview|publish  (multipart, field "file")
 * preview: reads and validates the Excel, returns counts, warnings and the
 * difference to the current library. publish: the same, then saves it.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail(403, "Request not allowed.");
  const secret = sessionSecret();
  const session = secret ? await verifySession(req.cookies.get(sessionCookieName())?.value, secret) : null;
  if (!session) return fail(401, "Sign in to update the library.");
  if (!storageMode()) return fail(503, storageProblem() ?? "Library storage is not set up on this server.");

  const mode = req.nextUrl.searchParams.get("mode") === "publish" ? "publish" : "preview";
  let file: File | null = null;
  try {
    const form = await req.formData();
    const f = form.get("file");
    file = f instanceof File ? f : null;
  } catch {
    return fail(400, "Upload an Excel file (.xlsx).");
  }
  if (!file) return fail(400, "Upload an Excel file (.xlsx).");
  if (!/\.xlsx$/i.test(file.name)) return fail(400, "Only .xlsx files are accepted.");
  if (file.size > 4 * 1024 * 1024) return fail(413, "The file is larger than 4 MB.");

  let current;
  try {
    current = await loadLibrary();
  } catch (e) {
    console.error("[PIT] library load failed", e);
    return fail(502, `The library storage answered: ${(e as Error).message}`);
  }
  const result = buildLibrary(new Uint8Array(await file.arrayBuffer()), { fileName: file.name, user: session.u }, current);
  if (!result.ok || !result.library) {
    return fail(422, result.errors.join(" "), { warnings: result.warnings });
  }
  const summary = {
    records: result.library.meta.records,
    patents: result.library.meta.patents,
    warnings: result.warnings,
    diff: result.diff,
    meta: result.library.meta,
  };
  if (mode === "publish") {
    try {
      await saveLibrary(result.library);
    } catch (e) {
      console.error("[PIT] library save failed", e);
      return fail(502, `The library could not be saved. The storage answered: ${(e as Error).message}`);
    }
  }
  return NextResponse.json({ ok: true, mode, data: summary }, { headers: NO_STORE });
}
