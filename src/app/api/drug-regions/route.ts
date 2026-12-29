import { NextResponse, type NextRequest } from "next/server";
import { regionPatentsMany } from "@/lib/library/regionPatentsService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX = 20;

/**
 * GET /api/drug-regions?eps=EP1,EP2 — for each EP patent of a drug: its Canadian and
 * Latin American family members with their status, and granted SPCs (EPO INPADOC).
 */
export async function GET(req: NextRequest) {
  const eps = [...new Set((req.nextUrl.searchParams.get("eps") ?? "").split(",").map((s) => s.trim()).filter(Boolean))].slice(0, MAX);
  const out = await regionPatentsMany(eps, true);
  return NextResponse.json({ ok: true, data: out }, { headers: { "Cache-Control": "private, max-age=600" } });
}
