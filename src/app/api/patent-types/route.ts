import { NextResponse, type NextRequest } from "next/server";
import { getPatentTypes } from "@/lib/library/patentTypeService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET /api/patent-types?eps=EP1,EP2 — what each patent protects, read from its first claim (EPO full text). */
export async function GET(req: NextRequest) {
  const eps = [...new Set((req.nextUrl.searchParams.get("eps") ?? "").split(",").map((s) => s.trim()).filter(Boolean))].slice(0, 20);
  const data = await getPatentTypes(eps);
  return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
