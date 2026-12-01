import { NextResponse, type NextRequest } from "next/server";
import { getAccessToken } from "@/lib/epo/auth";
import { opsGet } from "@/lib/epo/client";
import { demoModeEnabled, getCredentials, OPS_BASE_URL } from "@/lib/epo/config";
import { EpoError } from "@/lib/epo/errors";
import { parseRegisterXml } from "@/lib/epo/registerParser";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/health            → configuration status (no EPO request).
 * GET /api/health?check=1    → live check: OAuth token + one Register request
 *                              (EP2962690 or ?number=EPnnnnnnn) + parse summary.
 * Never returns credentials or tokens.
 */
export async function GET(req: NextRequest) {
  const configured = !!getCredentials();
  const base = {
    live: { configured, opsBaseUrl: OPS_BASE_URL },
    demo: { enabled: demoModeEnabled() },
  };
  if (req.nextUrl.searchParams.get("check") !== "1") {
    return NextResponse.json(base, { headers: { "Cache-Control": "no-store" } });
  }
  if (!configured) {
    return NextResponse.json(
      { ...base, check: { ok: false, step: "credentials", message: "EPO_CONSUMER_KEY / EPO_CONSUMER_SECRET not set" } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  const number = (req.nextUrl.searchParams.get("number") ?? "EP2962690").replace(/[^A-Z0-9]/gi, "").toUpperCase().replace(/[AB]\d$/, "");
  const started = Date.now();
  try {
    await getAccessToken();
    const tokenMs = Date.now() - started;
    const res = await opsGet(`/rest-services/register/publication/epodoc/${number}/biblio,events,procedural-steps`, "application/register+xml, application/xml;q=0.9");
    const raw = parseRegisterXml(res.body);
    return NextResponse.json(
      {
        ...base,
        check: {
          ok: true,
          number,
          tokenMs,
          totalMs: Date.now() - started,
          throttling: res.throttling,
          bytes: res.body.length,
          parsed: {
            grantDate: raw.grantDate,
            applicationNumber: raw.applicationRef?.docNumber ?? null,
            titleLanguages: raw.titles.map((t) => t.lang),
            status: raw.statuses[0]?.text ?? null,
            opponents: raw.opponents.length,
            appeals: raw.appeals.length,
            proceduralSteps: raw.proceduralSteps.length,
            proceduralStepPhases: [...new Set(raw.proceduralSteps.map((s) => s.phase))],
            proceduralStepDateTypes: [...new Set(raw.proceduralSteps.flatMap((s) => s.dates.map((d) => d.type)))],
            events: raw.events.length,
            constituents: raw.constituentsPresent,
          },
          // ?detail=1: public Register records relevant to opposition/appeal, to verify the classifier.
          ...(req.nextUrl.searchParams.get("detail") === "1"
            ? {
                oppositionAppealSteps: raw.proceduralSteps
                  .filter((st) => /oppos|appeal|petition/i.test(st.phase ?? ""))
                  .map((st) => ({
                    code: st.code,
                    phase: st.phase,
                    texts: st.texts.map((t) => `${t.type ?? ""}: ${t.text}`),
                    dates: st.dates.map((d) => `${d.type ?? ""}: ${d.date}`),
                    result: st.result,
                  })),
                oppositionAppealEvents: raw.events
                  .filter((e) => /oppos|appeal|petition|revoc|revok|oral proceedings/i.test(e.text ?? ""))
                  .map((e) => `${e.date} ${e.code ?? ""} ${e.text ?? ""}`),
                appealData: raw.appeals,
              }
            : {}),
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    const err = e instanceof EpoError ? { code: e.code, message: e.message, details: e.details ?? null } : { code: "INTERNAL_ERROR", message: (e as Error).message };
    return NextResponse.json({ ...base, check: { ok: false, ...err } }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
