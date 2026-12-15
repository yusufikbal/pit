import { NextResponse, type NextRequest } from "next/server";
import { coProductsFor } from "@/lib/colombia/invima";
import { getCoProducts } from "@/lib/colombia/fetch";
import type { RouteGroup } from "@/lib/library/productForm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const GROUPS = new Set(["oral", "injectable", "topical", "inhalation", "ophthalmic", "nasal", "rectal-vaginal", "transdermal"]);

/** GET /api/co-products?ingredients=a,b&form=injectable — INVIMA registrations in Colombia (CUM, datos.gov.co). */
export async function GET(req: NextRequest) {
  const ingredients = (req.nextUrl.searchParams.get("ingredients") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const form = req.nextUrl.searchParams.get("form");
  if (!ingredients.length) return NextResponse.json({ ok: true, data: { products: [] } });
  try {
    const all = await getCoProducts(ingredients);
    const products = coProductsFor(ingredients, form && GROUPS.has(form) ? (form as RouteGroup) : null, all);
    return NextResponse.json({ ok: true, data: { products } }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    console.warn("[PIT] INVIMA", (e as Error).message);
    return NextResponse.json({ ok: false, error: { message: "INVIMA's open data could not be read." } }, { status: 502 });
  }
}
