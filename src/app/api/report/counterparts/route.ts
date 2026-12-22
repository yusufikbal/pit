import { NextResponse, type NextRequest } from "next/server";
import { fileDateStamp, todayIso } from "@/lib/dates";
import { reportPdf } from "@/lib/report/pdf";
import { buildReports, parseWanted, type Wanted } from "@/lib/report/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX = 8;

/**
 * GET /api/report/counterparts?p=EP3043773~2034~Formulation&p=WO2025109499 — downloads one PDF
 * with the counterparts of the patents in Canada, Central America and Eastern Europe.
 * Signed-in users only (middleware).
 */
export async function GET(req: NextRequest) {
  const wanted = req.nextUrl.searchParams.getAll("p").map(parseWanted).filter((w): w is Wanted => !!w).slice(0, MAX);
  if (!wanted.length)
    return NextResponse.json({ ok: false, error: { code: "INVALID_PATENT_NUMBER", message: "Add at least one patent number (?p=EP…)." } }, { status: 400 });
  const pdf = await reportPdf(await buildReports(wanted), todayIso());
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="patent-karsiliklari-${fileDateStamp()}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
