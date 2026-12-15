import { NextResponse, type NextRequest } from "next/server";
import { caProductsFor } from "@/lib/canada/dpd";
import { getCaProducts } from "@/lib/canada/dpdFetch";
import type { RouteGroup } from "@/lib/library/productForm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const GROUPS = new Set(["oral", "injectable", "topical", "inhalation", "ophthalmic", "nasal", "rectal-vaginal", "transdermal"]);

/** GET /api/ca-products?ingredients=a,b&form=injectable — Health Canada Drug Product Database. */
export async function GET(req: NextRequest) {
  const ingredients = (req.nextUrl.searchParams.get("ingredients") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const form = req.nextUrl.searchParams.get("form");
  if (!ingredients.length) return NextResponse.json({ ok: true, data: { products: [], notRead: 0 } });
  try {
    const all = await getCaProducts(ingredients);
    const products = caProductsFor(ingredients, form && GROUPS.has(form) ? (form as RouteGroup) : null, all.products);
    return NextResponse.json({ ok: true, data: { products, notRead: all.notRead } }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    console.warn("[PIT] DPD", (e as Error).message);
    return NextResponse.json({ ok: false, error: { message: "Health Canada's Drug Product Database could not be read." } }, { status: 502 });
  }
}
