import { NextResponse, type NextRequest } from "next/server";
import { getEmaMedicines } from "@/lib/ema/fetch";
import { getEparType } from "@/lib/ema/eparFetch";
import { referenceCandidates, type EparTypes } from "@/lib/ema/medicines";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/ema-legal?ingredients=a,b — legal type (hybrid / generic / biosimilar / informed consent /
 * full) of the reference-medicine candidates, read from their EPAR pages on ema.europa.eu.
 * Pages that cannot be read are left out (the medicine then stays a reference candidate).
 */
export async function GET(req: NextRequest) {
  const ingredients = (req.nextUrl.searchParams.get("ingredients") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!ingredients.length) return NextResponse.json({ ok: true, data: {} });
  try {
    const data = await getEmaMedicines();
    const out: EparTypes = {};
    await Promise.all(
      referenceCandidates(ingredients, data).map(async (m) => {
        const t = await getEparType(m.url!);
        if (t) out[m.name] = { kind: t.kind, reference: t.reference };
      }),
    );
    return NextResponse.json({ ok: true, data: out }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    return NextResponse.json({ ok: false, error: { message: `EPAR pages could not be read: ${(e as Error).message}` } }, { status: 502 });
  }
}
