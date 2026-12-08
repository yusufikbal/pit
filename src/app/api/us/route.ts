import { NextResponse, type NextRequest } from "next/server";
import { getUsOrangeBook } from "@/lib/us/fetch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/us?ingredients=dolutegravir,lamivudine — FDA Orange Book products, patents and exclusivities. */
export async function GET(req: NextRequest) {
  const ingredients = (req.nextUrl.searchParams.get("ingredients") ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 6);
  if (!ingredients.length) return NextResponse.json({ ok: false, error: { message: "No ingredient given." } }, { status: 400 });
  try {
    const data = await getUsOrangeBook(ingredients);
    return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    console.error("[PIT] Orange Book", e);
    return NextResponse.json({ ok: false, error: { message: `FDA Orange Book could not be read: ${(e as Error).message}` } }, { status: 502 });
  }
}
