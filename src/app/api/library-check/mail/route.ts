import { NextResponse, type NextRequest } from "next/server";
import { sameOrigin, sessionCookieName } from "@/lib/auth/config";
import { sessionSecret, verifySession } from "@/lib/auth/session";
import { loadMailSettings, MAX_RECIPIENTS, saveMailSettings, sendCheckReport, sendTestMail } from "@/lib/library/checkMail";
import { loadCheckReport } from "@/lib/library/checkService";
import { loadLibrary, storageMode, storageProblem } from "@/lib/library/store";
import { parseRecipients } from "@/lib/mail/recipients";
import { checksFromInput } from "@/lib/library/recordInput";
import { mailFrom, mailMode, mailProblem } from "@/lib/mail/send";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };
const fail = (status: number, message: string) => NextResponse.json({ ok: false, error: { message } }, { status, headers: NO_STORE });

async function signedIn(req: NextRequest) {
  const secret = sessionSecret();
  return secret ? await verifySession(req.cookies.get(sessionCookieName())?.value, secret) : null;
}

const view = async () => ({ settings: await loadMailSettings(), problem: mailProblem(), from: mailFrom(), mode: mailMode() });

/** GET /api/library-check/mail — recipients, options, whether e-mail is set up (signed-in users only: the addresses are personal). */
export async function GET(req: NextRequest) {
  try {
    if (!(await signedIn(req))) return NextResponse.json({ ok: true, data: null }, { headers: NO_STORE });
    return NextResponse.json({ ok: true, data: storageMode() ? await view() : null }, { headers: NO_STORE });
  } catch (e) {
    return fail(502, (e as Error).message);
  }
}

/** PUT /api/library-check/mail { recipients, afterCheck } — saves the settings. */
export async function PUT(req: NextRequest) {
  if (!sameOrigin(req)) return fail(403, "Request not allowed.");
  const session = await signedIn(req);
  if (!session) return fail(401, "Sign in first.");
  if (!storageMode()) return fail(503, storageProblem() ?? "Storage is not set up on this server.");
  let body: { recipients?: unknown; afterCheck?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail(400, "Settings could not be read.");
  }
  const { valid, invalid } = parseRecipients(typeof body.recipients === "string" ? body.recipients.slice(0, 5000) : "");
  if (invalid.length) return fail(400, `Not an e-mail address: ${invalid.slice(0, 3).join(", ")}`);
  if (valid.length > MAX_RECIPIENTS) return fail(400, `At most ${MAX_RECIPIENTS} recipients.`);
  const current = await loadMailSettings();
  await saveMailSettings({
    recipients: valid,
    afterCheck: body.afterCheck === true,
    updatedAt: new Date().toISOString(),
    updatedBy: session.u,
    lastSent: current.lastSent,
  });
  return NextResponse.json({ ok: true, data: await view() }, { headers: NO_STORE });
}

/**
 * POST /api/library-check/mail { reason: "manual" | "after-check" | "test" } — sends the last report (or a test e-mail) now.
 * { reason: "file", file: { name, records, results } } — sends the check of a file that was not published.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail(403, "Request not allowed.");
  const session = await signedIn(req);
  if (!session) return fail(401, "Sign in first.");
  if (!storageMode()) return fail(503, storageProblem() ?? "Storage is not set up on this server.");
  const payload = (await req.json().catch(() => ({}))) as { reason?: unknown; file?: { name?: unknown; records?: unknown; results?: unknown } };
  const asked = payload.reason;
  const reason = asked === "after-check" || asked === "test" || asked === "file" ? asked : "manual";
  try {
    if (reason === "file") {
      const results = checksFromInput(payload.file?.results);
      const name = typeof payload.file?.name === "string" ? payload.file.name.slice(0, 120) : "";
      const records = typeof payload.file?.records === "number" ? Math.max(0, Math.min(100000, Math.floor(payload.file.records))) : 0;
      if (!results || !name) return fail(400, "The file check could not be read.");
      const r = await sendCheckReport(session.u, `File check of ${name}, sent from PIT by ${session.u}. The file was not published.`, { name, records, results });
      return NextResponse.json({ ok: true, data: { sent: true, to: r.to, view: await view() } }, { headers: NO_STORE });
    }
    if (reason === "test") {
      const r = await sendTestMail(session.u);
      return NextResponse.json({ ok: true, data: { sent: true, to: r.to, view: await view() } }, { headers: NO_STORE });
    }
    if (reason === "after-check") {
      const settings = await loadMailSettings();
      const lib = await loadLibrary();
      const report = await loadCheckReport(lib);
      // Only after a check of every medicine, and only when that option is on.
      if (!settings.afterCheck || !lib || (report?.results.length ?? 0) < lib.records.length)
        return NextResponse.json({ ok: true, data: { sent: false, view: await view() } }, { headers: NO_STORE });
    }
    const why = reason === "after-check" ? `Sent after a full library check by ${session.u}.` : `Sent from PIT by ${session.u}.`;
    const r = await sendCheckReport(session.u, why);
    return NextResponse.json({ ok: true, data: { sent: true, to: r.to, view: await view() } }, { headers: NO_STORE });
  } catch (e) {
    console.warn("[PIT] library check mail", (e as Error).message);
    return fail(502, (e as Error).message);
  }
}
