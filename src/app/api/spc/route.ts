import { NextResponse, type NextRequest } from "next/server";
import { EpoError, ERROR_HTTP_STATUS } from "@/lib/epo/errors";
import { InvalidPatentNumberError, normalizePatentNumber } from "@/lib/patentNumber";
import { getFamilyWithLegal } from "@/lib/services/familyService";
import { spcEvents } from "@/lib/spc/fromLegal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/spc?number=EP1234567 — SPC legal events in the INPADOC family of an EP patent. */
export async function GET(req: NextRequest) {
  try {
    const num = normalizePatentNumber(req.nextUrl.searchParams.get("number") ?? "");
    const family = await getFamilyWithLegal(num);
    return NextResponse.json({ ok: true, data: { number: num.display, events: spcEvents(family) } }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    if (e instanceof InvalidPatentNumberError) {
      return NextResponse.json({ ok: false, error: { code: "INVALID_PATENT_NUMBER", message: e.message } }, { status: 400 });
    }
    if (e instanceof EpoError) {
      return NextResponse.json(
        { ok: false, error: { code: e.code, message: e.code === "PATENT_NOT_FOUND" ? "No patent family was found for this number." : e.message } },
        { status: ERROR_HTTP_STATUS[e.code] ?? e.httpStatus, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("[PIT] SPC", e);
    return NextResponse.json({ ok: false, error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." } }, { status: 500 });
  }
}
