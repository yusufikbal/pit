import { NextResponse } from "next/server";
import { loadLibrary, storageMode } from "@/lib/library/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/library — the current drug patent library (signed-in users only, via middleware). */
export async function GET() {
  const storage = storageMode();
  try {
    const library = storage ? await loadLibrary() : null;
    return NextResponse.json({ ok: true, data: { storage, library } }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error("[PIT] library load failed", e);
    return NextResponse.json(
      { ok: false, error: { code: "INTERNAL_ERROR", message: "The library could not be loaded." } },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
