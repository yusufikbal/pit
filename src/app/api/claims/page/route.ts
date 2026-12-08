import { NextResponse, type NextRequest } from "next/server";
import { EpoError, ERROR_HTTP_STATUS } from "@/lib/epo/errors";
import { InvalidPatentNumberError, normalizePatentNumber } from "@/lib/patentNumber";
import { CLAIM_KINDS, getPageImage } from "@/lib/services/claimsService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/claims/page?number=EP2962690&kind=B1&page=7[&format=pdf] — one page of the original publication. */
export async function GET(req: NextRequest) {
  try {
    const num = normalizePatentNumber(req.nextUrl.searchParams.get("number") ?? "");
    const kind = (req.nextUrl.searchParams.get("kind") ?? "").toUpperCase();
    const page = Number(req.nextUrl.searchParams.get("page"));
    const format = req.nextUrl.searchParams.get("format") === "pdf" ? "pdf" : "png";
    if (!(CLAIM_KINDS as readonly string[]).includes(kind) || !Number.isInteger(page) || page < 1 || page > 2000) {
      return NextResponse.json({ ok: false, error: { code: "INVALID_PATENT_NUMBER", message: "Invalid page request." } }, { status: 400 });
    }
    const img = await getPageImage(num, kind, page, format);
    return new NextResponse(new Uint8Array(img.body), {
      headers: {
        "Content-Type": img.type,
        "Cache-Control": "private, max-age=86400, immutable",
        "Content-Disposition": `inline; filename="EP${num.number}${kind}-p${page}.${format}"`,
      },
    });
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
    console.error("[PIT] Unexpected error (page image)", e);
    return NextResponse.json({ ok: false, error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." } }, { status: 500 });
  }
}
