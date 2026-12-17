import { NextResponse, type NextRequest } from "next/server";
import { purpleFor } from "@/lib/us/purpleBook";
import { getPurpleBook } from "@/lib/us/purpleBookFetch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET /api/us-purple?ingredients=a — licensed biologics and FDA exclusivity dates (Purple Book). */
export async function GET(req: NextRequest) {
  const ingredients = (req.nextUrl.searchParams.get("ingredients") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const book = await getPurpleBook();
  if (!book) return NextResponse.json({ ok: false, error: { message: "The Purple Book could not be read." } }, { status: 502 });
  const products = ingredients.length ? purpleFor(ingredients, book.products) : [];
  return NextResponse.json({ ok: true, data: { edition: book.edition, file: book.file, source: book.source, products } }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
