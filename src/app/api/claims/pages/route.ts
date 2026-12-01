import { NextResponse, type NextRequest } from "next/server";
import { EpoError, ERROR_HTTP_STATUS } from "@/lib/epo/errors";
import { InvalidPatentNumberError, normalizePatentNumber } from "@/lib/patentNumber";
import { CLAIM_KINDS, getDocumentPages } from "@/lib/services/claimsService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/claims/pages?number=EP2962690&kind=B1 — page layout of the original document (claims pages). */
export async function GET(req: NextRequest) {
  try {
    const num = normalizePatentNumber(req.nextUrl.searchParams.get("number") ?? "");
    const kind = (req.nextUrl.searchParams.get("kind") ?? "").toUpperCase();
    if (!(CLAIM_KINDS as readonly string[]).includes(kind)) {
      return NextResponse.json({ ok: false, error: { code: "INVALID_PATENT_NUMBER", message: "Unsupported kind." } }, { status: 400 });
    }
    const pages = await getDocumentPages(num, kind);
    return NextResponse.json({ ok: true, data: pages }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    if (e instanceof InvalidPatentNumberError) {
      return NextResponse.json({ ok: false, error: { code: "INVALID_PATENT_NUMBER", message: e.message } }, { status: 400 });
    }
    if (e instanceof EpoError) {
      return NextResponse.json(
        { ok: false, error: { code: e.code, message: e.message, retryAfterSeconds: e.retryAfterSeconds } },
        { status: ERROR_HTTP_STATUS[e.code] ?? e.httpStatus, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("[PIT] Unexpected error (pages)", e);
    return NextResponse.json({ ok: false, error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." } }, { status: 500 });
  }
}
