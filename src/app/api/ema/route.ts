import { NextResponse } from "next/server";
import { getEmaMedicines } from "@/lib/ema/fetch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/ema — centrally authorised human medicines (EMA), for EU data protection in PIT Drug. */
export async function GET() {
  try {
    const data = await getEmaMedicines();
    return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    console.error("[PIT] EMA medicines", e);
    return NextResponse.json(
      { ok: false, error: { message: `EMA medicines data could not be retrieved: ${(e as Error).message}` } },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
