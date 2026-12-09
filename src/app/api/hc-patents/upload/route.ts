import { NextResponse, type NextRequest } from "next/server";
import { sameOrigin, sessionCookieName } from "@/lib/auth/config";
import { sessionSecret, verifySession } from "@/lib/auth/session";
import { storageMode, storageProblem } from "@/lib/library/store";
import type { HcDrug, HcListedPatent, HcPatentRegister } from "@/lib/canada/patentRegister";
import { loadPatentRegister, savePatentRegister } from "@/lib/canada/patentRegisterStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const fail = (status: number, message: string) => NextResponse.json({ ok: false, error: { message } }, { status, headers: NO_STORE });
const str = (v: unknown, max = 300) => (typeof v === "string" ? v.slice(0, max) : null);
const iso = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/**
 * POST /api/hc-patents/upload — JSON { fileName, drugs, patents } read from Patent.zip in the
 * browser (the archive itself can be larger than a request may be). Saved as the new version.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail(403, "Request not allowed.");
  const secret = sessionSecret();
  const session = secret ? await verifySession(req.cookies.get(sessionCookieName())?.value, secret) : null;
  if (!session) return fail(401, "Sign in to upload.");
  if (!storageMode()) return fail(503, storageProblem() ?? "Storage is not set up on this server.");
  let body: { fileName?: unknown; drugs?: unknown; patents?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail(400, "The register data could not be read.");
  }
  if (!Array.isArray(body.drugs) || !Array.isArray(body.patents) || body.drugs.length > 100_000 || body.patents.length > 200_000) {
    return fail(400, "The register data is incomplete.");
  }
  const drugs: HcDrug[] = (body.drugs as Record<string, unknown>[])
    .map((d) => ({ drugId: str(d.drugId, 20) ?? "", ingredients: str(d.ingredients) ?? "", brand: str(d.brand, 100) ?? "", din: str(d.din, 20), form: str(d.form, 60), strength: str(d.strength, 255) }))
    .filter((d) => d.drugId && d.ingredients);
  const patents: HcListedPatent[] = (body.patents as Record<string, unknown>[])
    .map((p) => ({ drugId: str(p.drugId, 20) ?? "", patent: (str(p.patent, 12) ?? "").replace(/\D/g, ""), category: str(p.category, 60), filed: iso(p.filed), granted: iso(p.granted), expires: iso(p.expires) }))
    .filter((p) => p.drugId && p.patent);
  if (!drugs.length || !patents.length) return fail(422, "No drugs or no patents in the register data.");
  let current: HcPatentRegister | null = null;
  try {
    current = await loadPatentRegister();
  } catch {
    current = null;
  }
  const data: HcPatentRegister = {
    meta: {
      version: (current?.meta.version ?? 0) + 1,
      updatedAt: new Date().toISOString(),
      updatedBy: session.u,
      fileName: str(body.fileName, 120) ?? "Patent.zip",
      drugs: drugs.length,
      patents: patents.length,
    },
    drugs,
    patents,
  };
  try {
    await savePatentRegister(data);
  } catch (e) {
    return fail(502, `The register could not be saved. The storage answered: ${(e as Error).message}`);
  }
  return NextResponse.json({ ok: true, data: data.meta }, { headers: NO_STORE });
}
