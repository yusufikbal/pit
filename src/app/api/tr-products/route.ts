import { NextResponse, type NextRequest } from "next/server";
import { getTrProducts } from "@/lib/turkey/fetch";
import { trProductsFor } from "@/lib/turkey/titck";
import type { RouteGroup } from "@/lib/library/productForm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const GROUPS = new Set(["oral", "injectable", "topical", "inhalation", "ophthalmic", "nasal", "rectal-vaginal", "transdermal"]);

/** GET /api/tr-products?ingredients=a,b&form=injectable — licensed products in Türkiye (TİTCK list). */
export async function GET(req: NextRequest) {
  const ingredients = (req.nextUrl.searchParams.get("ingredients") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const form = req.nextUrl.searchParams.get("form");
  const list = await getTrProducts();
  if (!list) return NextResponse.json({ ok: false, error: { message: "The TİTCK product list could not be read." } }, { status: 502 });
  const products = ingredients.length ? trProductsFor(ingredients, form && GROUPS.has(form) ? (form as RouteGroup) : null, list.products) : [];
  return NextResponse.json(
    { ok: true, data: { asOf: list.asOf, source: list.source, products } },
    { headers: { "Cache-Control": "private, max-age=3600" } },
  );
}
