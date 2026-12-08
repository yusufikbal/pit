import { NextResponse } from "next/server";
import { loadLibrary, storageMode, storageProblem } from "@/lib/library/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/library — the current drug patent library (signed-in users only, via middleware). */
export async function GET() {
  const storage = storageMode();
  try {
    const library = storage ? await loadLibrary() : null;
    return NextResponse.json(
      { ok: true, data: { storage, storageProblem: storageProblem(), library } },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    console.error("[PIT] library load failed", e);
    // The storage answered with an error: report it so it can be fixed (Blob errors carry no secrets).
    return NextResponse.json(
      { ok: true, data: { storage, storageProblem: `The library storage answered: ${(e as Error).message}`, library: null } },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
