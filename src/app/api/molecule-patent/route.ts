import { NextResponse, type NextRequest } from "next/server";
import { loadLibrary } from "@/lib/library/store";
import { findMoleculePatent } from "@/lib/library/moleculeService";
import { patentTypeMap } from "@/lib/library/entry";
import { recordPatentTypes } from "@/lib/library/patentTypeService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET /api/molecule-patent?title=…[&refresh=1] — the molecule patent of a library record (found when the library has only its date). */
export async function GET(req: NextRequest) {
  const title = req.nextUrl.searchParams.get("title") ?? "";
  try {
    const lib = await loadLibrary();
    const r = lib?.records.find((x) => x.title === title);
    if (!r) return NextResponse.json({ ok: false, error: { message: "No such record in the library." } }, { status: 404 });
    const types = patentTypeMap(await recordPatentTypes(r));
    const data = await findMoleculePatent(r, req.nextUrl.searchParams.get("refresh") === "1", types);
    return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch (e) {
    console.error("[PIT] molecule patent", e);
    return NextResponse.json({ ok: false, error: { message: (e as Error).message } }, { status: 502 });
  }
}
