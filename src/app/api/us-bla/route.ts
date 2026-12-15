import { NextResponse, type NextRequest } from "next/server";
import { parseApplications } from "@/lib/us/drugsFda";
import { getBlaApplications } from "@/lib/us/drugsFdaFetch";
import type { RouteGroup } from "@/lib/library/productForm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GROUPS = new Set(["oral", "injectable", "topical", "inhalation", "ophthalmic", "nasal", "rectal-vaginal", "transdermal"]);

/** GET /api/us-bla?ingredients=a&form=injectable — biologics licensed by the FDA (Drugs@FDA). */
export async function GET(req: NextRequest) {
  const ingredients = (req.nextUrl.searchParams.get("ingredients") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const form = req.nextUrl.searchParams.get("form");
  if (!ingredients.length) return NextResponse.json({ ok: true, data: [] });
  try {
    const raw = await getBlaApplications(ingredients);
    return NextResponse.json({ ok: true, data: parseApplications(raw, form && GROUPS.has(form) ? (form as RouteGroup) : null) }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    console.warn("[PIT] Drugs@FDA", (e as Error).message);
    return NextResponse.json({ ok: false, error: { message: "Drugs@FDA could not be read." } }, { status: 502 });
  }
}
