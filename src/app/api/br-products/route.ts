import { after, NextResponse, type NextRequest } from "next/server";
import { brProductsFor, withCmed } from "@/lib/brazil/anvisa";
import { getCmed } from "@/lib/brazil/cmedFetch";
import { getBrProducts, getBrRegistrations, refreshRegistrations, registrationsDue } from "@/lib/brazil/fetch";
import type { RouteGroup } from "@/lib/library/productForm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const GROUPS = new Set(["oral", "injectable", "topical", "inhalation", "ophthalmic", "nasal", "rectal-vaginal", "transdermal"]);

/**
 * GET /api/br-products?ingredients=a,b&form=… — medicines registered in Brazil (ANVISA open data),
 * with the dosage form from the CMED price list where the registration is priced, else from ANVISA's
 * form code, and the reference product ANVISA names.
 */
export async function GET(req: NextRequest) {
  const started = Date.now();
  const ingredients = (req.nextUrl.searchParams.get("ingredients") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const form = req.nextUrl.searchParams.get("form");
  const group = form && GROUPS.has(form) ? (form as RouteGroup) : null;
  const [list, cmed, regs] = await Promise.all([getBrProducts(), getCmed().catch(() => null), getBrRegistrations().catch(() => null)]);
  // Weekly, after the answer; not when this request already spent its time on the other two files.
  if (registrationsDue() && Date.now() - started < 8_000) after(refreshRegistrations);
  if (!list) return NextResponse.json({ ok: false, error: { message: "The ANVISA medicines list could not be read." } }, { status: 502 });
  const { products, excluded } = withCmed(ingredients.length ? brProductsFor(ingredients, list.products) : [], cmed?.index ?? null, group, regs);
  return NextResponse.json(
    {
      ok: true,
      data: {
        asOf: list.asOf,
        source: list.source,
        products,
        cmed: cmed ? { asOf: cmed.asOf, source: cmed.source } : null,
        form: group,
        excluded: excluded.map((p) => `${p.name} (${p.presentations?.[0] ?? (p.groups ?? []).join(", ")})`),
      },
    },
    { headers: { "Cache-Control": "private, max-age=3600" } },
  );
}
