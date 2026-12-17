import { NextResponse, type NextRequest } from "next/server";
import { sameOrigin, sessionCookieName } from "@/lib/auth/config";
import { sessionSecret, verifySession } from "@/lib/auth/session";
import { buildLibrary } from "@/lib/library/build";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const fail = (status: number, message: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ ok: false, error: { message }, ...extra }, { status, headers: NO_STORE });

/**
 * POST /api/library-check/file (multipart, field "file") — reads a library Excel for checking only.
 * The file is parsed with the same reader as a library upload and its records are returned; nothing
 * is saved and PIT's library stays as it is.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail(403, "Request not allowed.");
  const secret = sessionSecret();
  const session = secret ? await verifySession(req.cookies.get(sessionCookieName())?.value, secret) : null;
  if (!session) return fail(401, "Sign in to check a file.");
  let file: File | null = null;
  try {
    const f = (await req.formData()).get("file");
    file = f instanceof File ? f : null;
  } catch {
    return fail(400, "Upload an Excel file (.xlsx).");
  }
  if (!file) return fail(400, "Upload an Excel file (.xlsx).");
  if (!/\.xlsx$/i.test(file.name)) return fail(400, "Only .xlsx files are accepted.");
  if (file.size > 4 * 1024 * 1024) return fail(413, "The file is larger than 4 MB.");
  const result = buildLibrary(new Uint8Array(await file.arrayBuffer()), { fileName: file.name, user: session.u }, null);
  if (!result.ok || !result.library) return fail(422, result.errors.join(" "), { warnings: result.warnings });
  return NextResponse.json({ ok: true, data: { fileName: file.name, records: result.library.records, warnings: result.warnings } }, { headers: NO_STORE });
}
