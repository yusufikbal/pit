import { NextResponse, type NextRequest } from "next/server";
import { sameOrigin, sessionCookieName } from "@/lib/auth/config";
import { sessionSecret, verifySession } from "@/lib/auth/session";
import { loadMailSettings, MAX_RECIPIENTS, saveMailSettings, sendCheckReport } from "@/lib/library/checkMail";
import { loadCheckReport } from "@/lib/library/checkService";
import { loadLibrary, storageMode, storageProblem } from "@/lib/library/store";
import { parseRecipients } from "@/lib/mail/recipients";
import { mailFrom, mailProblem } from "@/lib/mail/send";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };
const fail = (status: number, message: string) => NextResponse.json({ ok: false, error: { message } }, { status, headers: NO_STORE });

async function signedIn(req: NextRequest) {
  const secret = sessionSecret();
  return secret ? await verifySession(req.cookies.get(sessionCookieName())?.value, secret) : null;
}

const view = async () => ({ settings: await loadMailSettings(), problem: mailProblem(), from: mailFrom() });

/** GET /api/library-check/mail — recipients, options, whether e-mail is set up. */
export async function GET() {
  try {
    return NextResponse.json({ ok: true, data: storageMode() ? await view() : null }, { headers: NO_STORE });
  } catch (e) {
    return fail(502, (e as Error).message);
  }
}

/** PUT /api/library-check/mail { recipients, afterCheck, weekly } — saves the settings. */
export async function PUT(req: NextRequest) {
  if (!sameOrigin(req)) return fail(403, "Request not allowed.");
  const session = await signedIn(req);
  if (!session) return fail(401, "Sign in first.");
  if (!storageMode()) return fail(503, storageProblem() ?? "Storage is not set up on this server.");
  let body: { recipients?: unknown; afterCheck?: unknown; weekly?: unknown };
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
    ...current,
    recipients: valid,
    afterCheck: body.afterCheck === true,
    weekly: body.weekly === true,
    updatedAt: new Date().toISOString(),
    updatedBy: session.u,
  });
  return NextResponse.json({ ok: true, data: await view() }, { headers: NO_STORE });
}

/** POST /api/library-check/mail { reason: "manual" | "after-check" } — sends the last report now. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail(403, "Request not allowed.");
  const session = await signedIn(req);
  if (!session) return fail(401, "Sign in first.");
  if (!storageMode()) return fail(503, storageProblem() ?? "Storage is not set up on this server.");
  const reason = ((await req.json().catch(() => ({}))) as { reason?: unknown }).reason === "after-check" ? "after-check" : "manual";
  try {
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
