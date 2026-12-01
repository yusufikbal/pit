import { NextResponse } from "next/server";
import { getUsage } from "@/lib/services/usageService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/usage — weekly EPO OPS fair-use quota: percent used/left and renewal time. */
export async function GET() {
  const data = await getUsage();
  return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "no-store" } });
}
