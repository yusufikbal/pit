import { NextResponse, type NextRequest } from "next/server";
import { designationsFor } from "@/lib/ema/orphan";
import { getOrphanDesignations } from "@/lib/ema/orphanFetch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/ema-orphan?ingredients=a,b — EMA orphan designations for the medicine's active substances. */
export async function GET(req: NextRequest) {
  const ingredients = (req.nextUrl.searchParams.get("ingredients") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  try {
    const all = await getOrphanDesignations();
    return NextResponse.json({ ok: true, data: designationsFor(ingredients, all) }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    console.error("[PIT] EMA orphan designations", e);
    return NextResponse.json({ ok: false, error: { message: `EMA orphan designations could not be read: ${(e as Error).message}` } }, { status: 502 });
  }
}
