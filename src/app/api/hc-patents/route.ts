import { NextResponse, type NextRequest } from "next/server";
import { storageMode } from "@/lib/library/store";
import { patentsForIngredients } from "@/lib/canada/patentRegister";
import { loadPatentRegister } from "@/lib/canada/patentRegisterStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/hc-patents[?ingredients=a,b] — the uploaded Health Canada Patent Register: its version
 * information and, with ingredients, the patents listed for products with exactly those ingredients.
 */
export async function GET(req: NextRequest) {
  try {
    const reg = storageMode() ? await loadPatentRegister() : null;
    const ingredients = (req.nextUrl.searchParams.get("ingredients") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const data = reg ? { meta: reg.meta, patents: ingredients.length ? patentsForIngredients(ingredients, reg) : [] } : null;
    return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return NextResponse.json({ ok: false, error: { message: `The storage answered: ${(e as Error).message}` } }, { status: 502 });
  }
}
