import { NextResponse, type NextRequest } from "next/server";
import { InvalidPatentNumberError, normalizeAnyNumber } from "@/lib/patentNumber";
import { getGlobal, GLOBAL_REGIONS, type GlobalRegion } from "@/lib/services/globalService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/global?number=EP2922553|WO…&regions=europe,us,canada,latin — Global Patent Search over the selected regions. */
export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get("number") ?? "";
  const requested = (req.nextUrl.searchParams.get("regions") ?? GLOBAL_REGIONS.join(","))
    .split(",")
    .map((r) => r.trim())
    .filter((r): r is GlobalRegion => (GLOBAL_REGIONS as string[]).includes(r));
  const regions = GLOBAL_REGIONS.filter((r) => requested.includes(r));
  if (!regions.length) {
    return NextResponse.json({ ok: false, error: { code: "INVALID_PATENT_NUMBER", message: "Select at least one region." } }, { status: 400 });
  }
  try {
    const num = normalizeAnyNumber(query);
    const data = await getGlobal(num, regions);
    return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (e) {
    if (e instanceof InvalidPatentNumberError) {
      return NextResponse.json({ ok: false, error: { code: "INVALID_PATENT_NUMBER", message: e.message } }, { status: 400 });
    }
    console.error("[PIT] Unexpected error (global route)", e);
    return NextResponse.json({ ok: false, error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." } }, { status: 500 });
  }
}
