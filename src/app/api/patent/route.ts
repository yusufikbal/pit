import { NextResponse, type NextRequest } from "next/server";
import { EpoError, ERROR_HTTP_STATUS } from "@/lib/epo/errors";
import { InvalidPatentNumberError, normalizePatentNumber } from "@/lib/patentNumber";
import { getPatent } from "@/lib/services/patentService";
import type { ApiErrorBody, ApiResponse } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function errorResponse(error: ApiErrorBody, status: number) {
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  if (error.retryAfterSeconds) headers["Retry-After"] = String(error.retryAfterSeconds);
  return NextResponse.json<ApiResponse>({ ok: false, error }, { status, headers });
}

/** GET /api/patent?number=EP3689365B1[&mode=live|demo] — Live is the default. */
export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get("number") ?? "";
  const mode = req.nextUrl.searchParams.get("mode") === "demo" ? "demo" : "live";
  let num;
  try {
    num = normalizePatentNumber(query);
  } catch (e) {
    if (e instanceof InvalidPatentNumberError) {
      return errorResponse({ code: "INVALID_PATENT_NUMBER", message: e.message }, 400);
    }
    throw e;
  }

  try {
    const data = await getPatent(num, query, mode);
    return NextResponse.json<ApiResponse>(
      { ok: true, data },
      { headers: { "Cache-Control": "private, max-age=300", "X-PIT-Data-Mode": mode } },
    );
  } catch (e) {
    if (e instanceof EpoError) {
      if (e.details) console.warn(`[PIT] ${e.code} for ${num.epodoc}: ${e.details}`);
      return errorResponse(
        { code: e.code, message: e.message, retryAfterSeconds: e.retryAfterSeconds },
        ERROR_HTTP_STATUS[e.code] ?? e.httpStatus,
      );
    }
    console.error("[PIT] Unexpected error", e);
    return errorResponse({ code: "INTERNAL_ERROR", message: "An unexpected error occurred." }, 500);
  }
}
