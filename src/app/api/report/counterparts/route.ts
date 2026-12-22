import { NextResponse, type NextRequest } from "next/server";
import { fileDateStamp, formatDateTime } from "@/lib/dates";
import { reportHtml } from "@/lib/report/html";
import { buildReports, embeddedFonts, parseWanted, type Wanted } from "@/lib/report/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX = 8;

/**
 * GET /api/report/counterparts?p=EP3043773~2034~Formulation&p=WO2025109499 — downloads one
 * self-contained HTML file with the counterparts of the patents in Canada, Central America and
 * Eastern Europe. Signed-in users only (middleware).
 */
export async function GET(req: NextRequest) {
  const wanted = req.nextUrl.searchParams.getAll("p").map(parseWanted).filter((w): w is Wanted => !!w).slice(0, MAX);
  if (!wanted.length)
    return NextResponse.json({ ok: false, error: { code: "INVALID_PATENT_NUMBER", message: "Add at least one patent number (?p=EP…)." } }, { status: 400 });
  const [patents, fonts] = await Promise.all([buildReports(wanted), embeddedFonts()]);
  const now = new Date();
  return new NextResponse(reportHtml(patents, { createdAt: formatDateTime(now.toISOString()), fonts }), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `attachment; filename="patent-karsiliklari-${fileDateStamp(now)}.html"`,
      "Cache-Control": "private, no-store",
    },
  });
}
