import { NextResponse, type NextRequest } from "next/server";
import { sameOrigin, sessionCookieName } from "@/lib/auth/config";
import { sessionSecret, verifySession } from "@/lib/auth/session";
import { readXlsx } from "@/lib/library/xlsx";
import { storageMode, storageProblem } from "@/lib/library/store";
import { mergeProducts, parseMriRows, readCsv, type MriData } from "@/lib/mri/model";
import { loadMri, saveMri } from "@/lib/mri/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const fail = (status: number, message: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ ok: false, error: { message }, ...extra }, { status, headers: NO_STORE });

/**
 * POST /api/mri/upload?mode=preview|publish[&replace=1]  (multipart, field "file": .xlsx or .csv)
 * preview: reads the export and returns the column mapping, counts and sample rows.
 * publish: the same, then adds the products to the stored ones (or replaces them with replace=1).
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail(403, "Request not allowed.");
  const secret = sessionSecret();
  const session = secret ? await verifySession(req.cookies.get(sessionCookieName())?.value, secret) : null;
  if (!session) return fail(401, "Sign in to upload.");
  if (!storageMode()) return fail(503, storageProblem() ?? "Storage is not set up on this server.");

  const mode = req.nextUrl.searchParams.get("mode") === "publish" ? "publish" : "preview";
  const replace = req.nextUrl.searchParams.get("replace") === "1";
  let file: File | null = null;
  try {
    const f = (await req.formData()).get("file");
    file = f instanceof File ? f : null;
  } catch {
    file = null;
  }
  if (!file) return fail(400, "Upload the MRI export (.xlsx or .csv).");
  if (!/\.(xlsx|csv)$/i.test(file.name)) return fail(400, "Only .xlsx or .csv files are accepted.");
  if (file.size > 6 * 1024 * 1024) return fail(413, "The file is larger than 6 MB.");

  let rows;
  try {
    const buf = new Uint8Array(await file.arrayBuffer());
    rows = /\.csv$/i.test(file.name) ? readCsv(new TextDecoder("utf-8").decode(buf)) : readXlsx(buf).rows;
  } catch (e) {
    return fail(422, `The file could not be read: ${(e as Error).message}`);
  }
  const parsed = parseMriRows(rows);
  if (parsed.errors.length) return fail(422, parsed.errors.join(" "), { warnings: parsed.warnings });

  let current: MriData | null;
  try {
    current = await loadMri();
  } catch (e) {
    return fail(502, `The storage answered: ${(e as Error).message}`);
  }
  const merged = replace || !current ? { products: parsed.products, added: parsed.products.length, updated: 0 } : mergeProducts(current.products, parsed.products);
  const data: MriData = {
    meta: {
      version: (current?.meta.version ?? 0) + 1,
      updatedAt: new Date().toISOString(),
      updatedBy: session.u,
      files: [...(replace ? [] : (current?.meta.files ?? [])), file.name].slice(-50),
      products: merged.products.length,
    },
    products: merged.products,
  };
  const summary = {
    rows: parsed.products.length,
    headerRow: parsed.headerRow,
    mapping: parsed.mapping,
    sample: parsed.products.slice(0, 6),
    withDate: parsed.products.filter((p) => p.date).length,
    withSubstance: parsed.products.filter((p) => p.inn.length).length,
    warnings: parsed.warnings,
    added: merged.added,
    updated: merged.updated,
    total: merged.products.length,
    replace,
    meta: data.meta,
  };
  if (mode === "publish") {
    try {
      await saveMri(data);
    } catch (e) {
      return fail(502, `The data could not be saved. The storage answered: ${(e as Error).message}`);
    }
  }
  return NextResponse.json({ ok: true, mode, data: summary }, { headers: NO_STORE });
}
