import { NextResponse, type NextRequest } from "next/server";
import { EpoError, ERROR_HTTP_STATUS } from "@/lib/epo/errors";
import { InvalidPatentNumberError, normalizeAnyNumber } from "@/lib/patentNumber";
import { epFromRegister, epOfFamily, getFamilyWithLegal } from "@/lib/services/familyService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/resolve?number=WO2010068253 — the EP publication in the same INPADOC family. */
export async function GET(req: NextRequest) {
  try {
    const num = normalizeAnyNumber(req.nextUrl.searchParams.get("number") ?? "");
    if (num.country === "EP") return NextResponse.json({ ok: true, data: { input: num.display, ep: num.display } });
    const fam = await getFamilyWithLegal(num);
    const ep = epOfFamily(fam) ?? (await epFromRegister(fam, num));
    if (!ep) {
      return NextResponse.json(
        { ok: false, error: { code: "PATENT_NOT_FOUND", message: `No European patent (EP) in the family of ${num.display}.` } },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true, data: { input: num.display, ep } }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    if (e instanceof InvalidPatentNumberError) {
      return NextResponse.json({ ok: false, error: { code: "INVALID_PATENT_NUMBER", message: e.message } }, { status: 400 });
    }
    if (e instanceof EpoError) {
      const message = e.code === "PATENT_NOT_FOUND" ? "No patent family was found for this number in the EPO database." : e.message;
      return NextResponse.json({ ok: false, error: { code: e.code, message } }, { status: ERROR_HTTP_STATUS[e.code] ?? e.httpStatus });
    }
    console.error("[PIT] resolve", e);
    return NextResponse.json({ ok: false, error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." } }, { status: 500 });
  }
}
