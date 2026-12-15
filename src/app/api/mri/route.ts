import { NextResponse, type NextRequest } from "next/server";
import { storageMode } from "@/lib/library/store";
import { mriProductsFor } from "@/lib/mri/model";
import { loadMri } from "@/lib/mri/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/mri — uploaded MRI (decentralised / mutual recognition) products.
 *   ?meta=1             only the summary (no products): the stored data can be large
 *   ?ingredients=a,b    only the products with exactly these active substances
 */
export async function GET(req: NextRequest) {
  try {
    const data = storageMode() ? await loadMri() : null;
    const q = req.nextUrl.searchParams;
    const ingredients = (q.get("ingredients") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const out = !data
      ? null
      : q.get("meta") === "1"
        ? { meta: data.meta, products: [] }
        : ingredients.length
          ? { meta: data.meta, products: mriProductsFor(ingredients, data) }
          : data;
    return NextResponse.json({ ok: true, data: out }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error("[PIT] MRI load failed", e);
    return NextResponse.json({ ok: false, error: { message: `The storage answered: ${(e as Error).message}` } }, { status: 502 });
  }
}
