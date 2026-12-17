import { NextResponse, type NextRequest } from "next/server";
import { persistent } from "@/lib/persistentCache";
import { DRUGSFDA, earliestApproval, firstApprovalQuery } from "@/lib/us/firstApproval";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/first-approval?ingredient=a — earliest FDA approval of the single substance (Drugs@FDA). */
export async function GET(req: NextRequest) {
  const ingredient = (req.nextUrl.searchParams.get("ingredient") ?? "").trim();
  if (!ingredient) return NextResponse.json({ ok: true, data: null });
  try {
    const data = await persistent(["first-approval-v1", ingredient.toLowerCase()], 7 * 24 * 3600, async () => {
      const res = await fetch(`${DRUGSFDA}?search=${encodeURIComponent(firstApprovalQuery(ingredient))}&limit=100`, { cache: "no-store" });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return earliestApproval(ingredient, ((await res.json()) as { results?: never[] }).results ?? []);
    });
    return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    return NextResponse.json({ ok: false, error: { message: `Drugs@FDA could not be read: ${(e as Error).message}` } }, { status: 502 });
  }
}
