import { NextResponse } from "next/server";
import { readHealth, runHealthChecks } from "@/lib/sources/health";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET: the stored health snapshot. POST: check every source now (signed-in users; the middleware checks the session). */
export async function GET() {
  return NextResponse.json({ ok: true, data: await readHealth() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST() {
  return NextResponse.json({ ok: true, data: await runHealthChecks() }, { headers: { "Cache-Control": "no-store" } });
}
