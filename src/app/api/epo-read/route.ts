import { NextResponse, type NextRequest } from "next/server";
import { opsGet } from "@/lib/epo/client";
import { EpoError, ERROR_HTTP_STATUS } from "@/lib/epo/errors";
import { tempReadAllowed, tempReadOpsPath } from "@/lib/epo/tempRead";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

/** GET /api/epo-read?kind=legal|register|claims&number=EPnnnnnnn — temporary, see lib/epo/tempRead.ts. */
export async function GET(req: NextRequest) {
  if (!(await tempReadAllowed(req.headers.get("authorization")))) {
    return NextResponse.json({ ok: false, error: { code: "AUTH_REQUIRED", message: "Not allowed." } }, { status: 401, headers: noStore });
  }
  const path = tempReadOpsPath(req.nextUrl.searchParams.get("kind"), req.nextUrl.searchParams.get("number"));
  if (!path) return NextResponse.json({ ok: false, error: { code: "BAD_REQUEST", message: "Unknown look-up." } }, { status: 400, headers: noStore });
  try {
    const r = await opsGet(path);
    return new NextResponse(r.body, { headers: { ...noStore, "Content-Type": "application/xml; charset=utf-8", "X-Content-Type-Options": "nosniff" } });
  } catch (e) {
    if (e instanceof EpoError) {
      return NextResponse.json(
        { ok: false, error: { code: e.code, message: e.message, retryAfterSeconds: e.retryAfterSeconds } },
        { status: ERROR_HTTP_STATUS[e.code] ?? e.httpStatus, headers: noStore },
      );
    }
    return NextResponse.json({ ok: false, error: { code: "INTERNAL_ERROR", message: "Unexpected error." } }, { status: 500, headers: noStore });
  }
}
