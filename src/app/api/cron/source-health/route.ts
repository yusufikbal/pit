import { NextResponse } from "next/server";
import { runHealthChecks } from "@/lib/sources/health";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Daily Vercel cron: checks every source and stores the snapshot (the middleware checks CRON_SECRET). */
export async function GET() {
  const snap = await runHealthChecks();
  const failed = Object.values(snap.sources).filter((s) => !s.last.ok).map((s) => s.last.id);
  return NextResponse.json({ ok: true, checked: Object.keys(snap.sources).length, failed }, { headers: { "Cache-Control": "no-store" } });
}
