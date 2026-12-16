import { NextResponse, type NextRequest } from "next/server";
import { getUsStatuses, usptoEnabled } from "@/lib/us/usptoFetch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET /api/us-status?apps=US 202016774666,… — USPTO status, continuity and PTA (needs USPTO_API_KEY). */
export async function GET(req: NextRequest) {
  if (!usptoEnabled()) return NextResponse.json({ ok: true, data: null, configured: false });
  const apps = (req.nextUrl.searchParams.get("apps") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const data = await getUsStatuses(apps);
  return NextResponse.json({ ok: true, data, configured: true }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
