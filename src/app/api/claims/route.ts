import { NextResponse, type NextRequest } from "next/server";
import { EpoError, ERROR_HTTP_STATUS } from "@/lib/epo/errors";
import { InvalidPatentNumberError, normalizePatentNumber } from "@/lib/patentNumber";
import { CLAIM_KINDS, getClaims } from "@/lib/services/claimsService";
import type { ApiErrorBody, ClaimsApiResponse } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function errorResponse(error: ApiErrorBody, status: number) {
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  if (error.retryAfterSeconds) headers["Retry-After"] = String(error.retryAfterSeconds);
  return NextResponse.json<ClaimsApiResponse>({ ok: false, error }, { status, headers });
}

/** GET /api/claims?number=EP2962690&kind=B1 — claims of one EP publication (EPO OPS full text, live only). */
export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get("number") ?? "";
  let num;
  try {
    num = normalizePatentNumber(query);
  } catch (e) {
    if (e instanceof InvalidPatentNumberError) return errorResponse({ code: "INVALID_PATENT_NUMBER", message: e.message }, 400);
    throw e;
  }
  const kind = (req.nextUrl.searchParams.get("kind") ?? num.kind ?? "").toUpperCase();
  if (!(CLAIM_KINDS as readonly string[]).includes(kind)) {
    return errorResponse(
      { code: "INVALID_PATENT_NUMBER", message: `Claims can be requested for kinds ${CLAIM_KINDS.join(", ")}.` },
      400,
    );
  }
  try {
    const data = await getClaims(num, kind);
    return NextResponse.json<ClaimsApiResponse>({ ok: true, data }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    if (e instanceof EpoError) {
      if (e.details) console.warn(`[PIT] ${e.code} for claims EP${num.number}${kind}: ${e.details}`);
      return errorResponse(
        { code: e.code, message: e.message, retryAfterSeconds: e.retryAfterSeconds },
        ERROR_HTTP_STATUS[e.code] ?? e.httpStatus,
      );
    }
    console.error("[PIT] Unexpected error (claims)", e);
    return errorResponse({ code: "INTERNAL_ERROR", message: "An unexpected error occurred." }, 500);
  }
}
