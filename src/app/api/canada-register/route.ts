import { NextResponse } from "next/server";
import { getHealthCanadaRegisters } from "@/lib/canada/fetch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/canada-register — Health Canada data protection and CSP registers (human use). */
export async function GET() {
  const data = await getHealthCanadaRegisters();
  return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
