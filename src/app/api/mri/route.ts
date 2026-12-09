import { NextResponse } from "next/server";
import { storageMode } from "@/lib/library/store";
import { loadMri } from "@/lib/mri/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/mri — uploaded MRI (decentralised / mutual recognition) products. */
export async function GET() {
  try {
    const data = storageMode() ? await loadMri() : null;
    return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error("[PIT] MRI load failed", e);
    return NextResponse.json({ ok: false, error: { message: `The storage answered: ${(e as Error).message}` } }, { status: 502 });
  }
}
