import { NextResponse, type NextRequest } from "next/server";
import { brProductsFor, withCmed } from "@/lib/brazil/anvisa";
import { getCmed } from "@/lib/brazil/cmedFetch";
import { getBrProducts } from "@/lib/brazil/fetch";
import type { RouteGroup } from "@/lib/library/productForm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const GROUPS = new Set(["oral", "injectable", "topical", "inhalation", "ophthalmic", "nasal", "rectal-vaginal", "transdermal"]);

/**
 * GET /api/br-products?ingredients=a,b&form=… — medicines registered in Brazil (ANVISA open data),
 * with the dosage form from the CMED price list where the registration is priced.
 */
export async function GET(req: NextRequest) {
  const ingredients = (req.nextUrl.searchParams.get("ingredients") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const form = req.nextUrl.searchParams.get("form");
  const group = form && GROUPS.has(form) ? (form as RouteGroup) : null;
  const [list, cmed] = await Promise.all([getBrProducts(), getCmed().catch(() => null)]);
  if (!list) return NextResponse.json({ ok: false, error: { message: "The ANVISA medicines list could not be read." } }, { status: 502 });
  const { products, excluded } = withCmed(ingredients.length ? brProductsFor(ingredients, list.products) : [], cmed?.index ?? null, group);
  return NextResponse.json(
    {
      ok: true,
      data: {
        asOf: list.asOf,
        source: list.source,
        products,
        cmed: cmed ? { asOf: cmed.asOf, source: cmed.source } : null,
        form: group,
        excluded: excluded.map((p) => `${p.name} (${(p.presentations ?? []).slice(0, 1).join("")})`),
      },
    },
    { headers: { "Cache-Control": "private, max-age=3600" } },
  );
}
