import { after, NextResponse, type NextRequest } from "next/server";
import { storageMode } from "@/lib/library/store";
import { patentsForIngredients } from "@/lib/canada/patentRegister";
import { loadPatentRegister } from "@/lib/canada/patentRegisterStore";
import { refreshDue, refreshPatentRegister } from "@/lib/canada/patentRegisterFetch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/hc-patents[?ingredients=a,b] — the Health Canada Patent Register kept by PIT: version
 * information and, with ingredients, the patents listed for products with exactly those ingredients.
 * When the copy is older than a day, a new Patent.zip is downloaded after the response.
 */
export async function GET(req: NextRequest) {
  try {
    const reg = storageMode() ? await loadPatentRegister() : null;
    if (storageMode() && refreshDue(reg?.meta ?? null)) {
      after(async () => {
        try {
          await refreshPatentRegister();
        } catch (e) {
          console.warn("[PIT] Patent Register refresh failed:", (e as Error).message);
        }
      });
    }
    const ingredients = (req.nextUrl.searchParams.get("ingredients") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const data = reg ? { meta: reg.meta, patents: ingredients.length ? patentsForIngredients(ingredients, reg) : [] } : null;
    return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return NextResponse.json({ ok: false, error: { message: `The storage answered: ${(e as Error).message}` } }, { status: 502 });
  }
}
