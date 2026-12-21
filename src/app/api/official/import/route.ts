import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { sameOrigin, sessionCookieName } from "@/lib/auth/config";
import { sessionSecret, verifySession } from "@/lib/auth/session";
import { storageMode, storageProblem } from "@/lib/library/store";
import { adapterFor } from "@/lib/official/adapters";
import { parseOfficialFile } from "@/lib/official/importer";
import { loadDataset, preview, publish, recordFailure } from "@/lib/official/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };
const fail = (status: number, message: string) => NextResponse.json({ ok: false, error: { message } }, { status, headers: NO_STORE });

/**
 * POST /api/official/import?country=AE&source=ede&mode=preview|publish&merge=1&confirm=1 (multipart "file")
 * An official export (XLSX / CSV / JSON) read with the source's adapter. preview: what would change,
 * nothing saved. publish: saved (previous dataset kept, changes logged, raw rows stored).
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail(403, "Request not allowed.");
  const secret = sessionSecret();
  const session = secret ? await verifySession(req.cookies.get(sessionCookieName())?.value, secret) : null;
  if (!session) return fail(401, "Sign in to import official data.");
  const q = req.nextUrl.searchParams;
  const adapter = adapterFor(q.get("country") ?? "", q.get("source") ?? "");
  if (!adapter) return fail(404, "Unknown source.");
  const publishing = q.get("mode") === "publish";
  if (publishing && !storageMode()) return fail(503, storageProblem() ?? "Storage is not set up.");
  const mode = q.get("merge") === "1" ? "merge" : "replace";
  let file: File | null = null;
  try {
    const f = (await req.formData()).get("file");
    file = f instanceof File ? f : null;
  } catch {
    return fail(400, "Upload the official file.");
  }
  if (!file) return fail(400, "Upload the official file.");
  if (!/\.(xlsx|csv|json|txt)$/i.test(file.name)) return fail(400, "Only .xlsx, .csv or .json files are accepted.");
  if (file.size > 25 * 1024 * 1024) return fail(413, "The file is larger than 25 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const fileHash = createHash("sha256").update(bytes).digest("hex");
  const now = new Date().toISOString();
  let parsed;
  try {
    parsed = parseOfficialFile(bytes, file.name, adapter, { now });
  } catch (e) {
    if (publishing) await recordFailure(adapter, { at: now, by: session.u, method: "import", file: file.name, records: 0, diff: null, errors: 1, message: (e as Error).message, fileHash });
    return fail(422, (e as Error).message);
  }
  const current = await loadDataset(adapter).catch(() => null);
  const view = {
    file: file.name,
    fileHash,
    columns: parsed.columns,
    mapping: parsed.mapping,
    unknownColumns: parsed.unknownColumns,
    issues: parsed.issues.slice(0, 100),
    issueCount: parsed.issues.length,
    sample: parsed.records.slice(0, 8),
    preview: (() => {
      const p = preview(adapter, current, parsed, mode);
      return { ...p, diff: { ...p.diff, addedIds: undefined, changedIds: undefined, removedIds: undefined } };
    })(),
  };
  if (!publishing) return NextResponse.json({ ok: true, data: view }, { headers: NO_STORE });
  try {
    const { run } = await publish(adapter, parsed, { mode, by: session.u, file: file.name, fileHash, confirmDrop: q.get("confirm") === "1", now });
    return NextResponse.json({ ok: true, data: { ...view, run } }, { headers: NO_STORE });
  } catch (e) {
    await recordFailure(adapter, { at: now, by: session.u, method: "import", file: file.name, records: parsed.records.length, diff: null, errors: parsed.issues.length, message: (e as Error).message, fileHash });
    return fail(409, (e as Error).message);
  }
}
