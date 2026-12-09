import { NextResponse, type NextRequest } from "next/server";
import { EpoError, ERROR_HTTP_STATUS } from "@/lib/epo/errors";
import { InvalidPatentNumberError, normalizeAnyNumber } from "@/lib/patentNumber";
import { REGIONS, type RegionId } from "@/lib/latin/buildLatin";
import { getRegion } from "@/lib/services/latinService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/latin?number=EP2922553|WO…|US…[&region=latin|canada|us] — family members in the region and their legal status (EPO OPS, INPADOC). */
export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get("number") ?? "";
  try {
    const num = normalizeAnyNumber(query);
    const r = req.nextUrl.searchParams.get("region") ?? "latin";
    const region: RegionId = r in REGIONS ? (r as RegionId) : "latin";
    const data = await getRegion(num, region);
    return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch (e) {
    if (e instanceof InvalidPatentNumberError) {
      return NextResponse.json({ ok: false, error: { code: "INVALID_PATENT_NUMBER", message: e.message } }, { status: 400 });
    }
    if (e instanceof EpoError) {
      const message =
        e.code === "PATENT_NOT_FOUND" ? "No patent family was found for this number in the EPO database." : e.message;
      return NextResponse.json(
        { ok: false, error: { code: e.code, message, retryAfterSeconds: e.retryAfterSeconds } },
        { status: ERROR_HTTP_STATUS[e.code] ?? e.httpStatus, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("[PIT] Unexpected error (latin)", e);
    return NextResponse.json({ ok: false, error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." } }, { status: 500 });
  }
}
