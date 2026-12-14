import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/auth/password";
import { loadMailSettings, sendCheckReport } from "@/lib/library/checkMail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * GET /api/cron/library-check-mail — Vercel Cron (vercel.json, Monday mornings). Vercel sends
 * "Authorization: Bearer <CRON_SECRET>"; without CRON_SECRET set, the route refuses every call.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || secret.length < 16 || !safeEqual(auth, `Bearer ${secret}`))
    return NextResponse.json({ ok: false, error: { message: "Not allowed." } }, { status: 401, headers: NO_STORE });
  try {
    const settings = await loadMailSettings();
    if (!settings.weekly || !settings.recipients.length) return NextResponse.json({ ok: true, data: { sent: false, reason: "Weekly e-mail is off." } }, { headers: NO_STORE });
    const r = await sendCheckReport("weekly e-mail", "Weekly e-mail from PIT (every Monday).");
    return NextResponse.json({ ok: true, data: { sent: true, to: r.to } }, { headers: NO_STORE });
  } catch (e) {
    console.warn("[PIT] weekly library check mail", (e as Error).message);
    return NextResponse.json({ ok: false, error: { message: (e as Error).message } }, { status: 502, headers: NO_STORE });
  }
}
