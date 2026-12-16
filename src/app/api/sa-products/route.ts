import { NextResponse, type NextRequest } from "next/server";
import { getSaProducts } from "@/lib/saudi/fetch";
import { saProductsFor } from "@/lib/saudi/sfda";
import type { RouteGroup } from "@/lib/library/productForm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const GROUPS = new Set(["oral", "injectable", "topical", "inhalation", "ophthalmic", "nasal", "rectal-vaginal", "transdermal"]);

/** GET /api/sa-products?ingredients=a,b&form=… — SFDA registered human medicines (open data). */
export async function GET(req: NextRequest) {
  const ingredients = (req.nextUrl.searchParams.get("ingredients") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const form = req.nextUrl.searchParams.get("form");
  const list = await getSaProducts();
  if (!list) return NextResponse.json({ ok: false, error: { message: "SFDA open data could not be read." } }, { status: 502 });
  const products = ingredients.length ? saProductsFor(ingredients, form && GROUPS.has(form) ? (form as RouteGroup) : null, list.products) : [];
  return NextResponse.json({ ok: true, data: { edition: list.edition, files: list.files, source: list.source, products } }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
