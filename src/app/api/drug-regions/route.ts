import { NextResponse, type NextRequest } from "next/server";
import { EpoError } from "@/lib/epo/errors";
import { buildLatinResult } from "@/lib/latin/buildLatin";
import type { DrugRegionPatents } from "@/lib/library/regions";
import { normalizePatentNumber } from "@/lib/patentNumber";
import { getFamilyWithLegal } from "@/lib/services/familyService";
import { grantedSpcs, spcEvents } from "@/lib/spc/fromLegal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX = 20;

/**
 * GET /api/drug-regions?eps=EP1,EP2 — for each EP patent of a drug: its Canadian and
 * Latin American family members with their status, and granted SPCs (EPO INPADOC).
 */
export async function GET(req: NextRequest) {
  const eps = [...new Set((req.nextUrl.searchParams.get("eps") ?? "").split(",").map((s) => s.trim()).filter(Boolean))].slice(0, MAX);
  const out: DrugRegionPatents[] = [];
  let next = 0;
  async function worker() {
    while (next < eps.length) {
      const ep = eps[next++];
      try {
        const num = normalizePatentNumber(ep);
        const fam = await getFamilyWithLegal(num);
        const now = new Date();
        const ca = buildLatinResult(fam, num.display, num.number, now, "canada");
        const la = buildLatinResult(fam, num.display, num.number, now, "latin");
        out.push({ ep, canada: [...ca.direct, ...ca.related], latin: [...la.direct, ...la.related], spc: grantedSpcs(spcEvents(fam)), error: null });
      } catch (e) {
        const msg =
          e instanceof EpoError && e.code === "PATENT_NOT_FOUND" ? "No family data at the EPO." : e instanceof EpoError ? e.message : "Not retrieved.";
        if (!(e instanceof EpoError)) console.error("[PIT] drug-regions", ep, e);
        out.push({ ep, canada: [], latin: [], spc: [], error: msg });
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  out.sort((a, b) => eps.indexOf(a.ep) - eps.indexOf(b.ep));
  return NextResponse.json({ ok: true, data: out }, { headers: { "Cache-Control": "private, max-age=600" } });
}
