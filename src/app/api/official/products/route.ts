import { NextResponse, type NextRequest } from "next/server";
import { adapterFor } from "@/lib/official/adapters";
import { matchProducts } from "@/lib/official/match";
import { loadDataset } from "@/lib/official/store";
import type { RouteGroup } from "@/lib/library/productForm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GROUPS = new Set(["oral", "injectable", "topical", "inhalation", "ophthalmic", "nasal", "rectal-vaginal", "transdermal"]);

/** GET /api/official/products?country=AE&source=ede&ingredients=a,b&form=… — products in PIT's copy of the official dataset. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const adapter = adapterFor(q.get("country") ?? "", q.get("source") ?? "");
  if (!adapter) return NextResponse.json({ ok: false, error: { message: "Unknown source." } }, { status: 404 });
  const ingredients = (q.get("ingredients") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const form = q.get("form");
  const data = await loadDataset(adapter).catch(() => null);
  const result = data && ingredients.length ? matchProducts(ingredients, form && GROUPS.has(form) ? (form as RouteGroup) : null, data.records) : null;
  return NextResponse.json(
    {
      ok: true,
      data: {
        source: { country: adapter.country, id: adapter.id, authority: adapter.authority, name: adapter.name, url: adapter.sourceUrl },
        meta: data?.meta ?? null,
        result,
      },
    },
    { headers: { "Cache-Control": "private, max-age=300" } },
  );
}
