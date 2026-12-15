import { NextResponse, type NextRequest } from "next/server";
import { brProductsFor } from "@/lib/brazil/anvisa";
import { getBrProducts } from "@/lib/brazil/fetch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET /api/br-products?ingredients=a,b — medicines registered in Brazil (ANVISA open data). */
export async function GET(req: NextRequest) {
  const ingredients = (req.nextUrl.searchParams.get("ingredients") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const list = await getBrProducts();
  if (!list) return NextResponse.json({ ok: false, error: { message: "The ANVISA medicines list could not be read." } }, { status: 502 });
  const products = ingredients.length ? brProductsFor(ingredients, list.products) : [];
  return NextResponse.json({ ok: true, data: { asOf: list.asOf, source: list.source, products } }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
