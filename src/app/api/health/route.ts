import { NextResponse, type NextRequest } from "next/server";
import { getAccessToken } from "@/lib/epo/auth";
import { opsGet } from "@/lib/epo/client";
import { demoModeEnabled, getCredentials, OPS_BASE_URL } from "@/lib/epo/config";
import { EpoError } from "@/lib/epo/errors";
import { parseRegisterXml } from "@/lib/epo/registerParser";
import { normalizePatentNumber } from "@/lib/patentNumber";
import { englishOrFirst, parseClaimsXml } from "@/lib/epo/claimsParser";
import { lastQuotaObservation } from "@/lib/epo/quota";
import { fetchClaimsXml, getDocumentPages } from "@/lib/services/claimsService";
import { isLatin, LATIN_AMERICA } from "@/lib/epo/familyParser";
import { getFamilyWithLegal } from "@/lib/services/familyService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/health            → configuration status (no EPO request).
 * GET /api/health?check=1    → live check: OAuth token + one Register request
 *                              (EP2962690 or ?number=EPnnnnnnn) + parse summary.
 *   &claims=B1                → also retrieves the claims of that publication
 *                              (OPS published-data full text) and summarises them.
 *   &family=latin|canada      → INPADOC family with legal events; lists the Latin
 *                              American (or Canadian) members and their legal events.
 *                              &family=all also lists every country.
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
    const claimsKind = req.nextUrl.searchParams.get("claims")?.toUpperCase() ?? null;
    let claims: Record<string, unknown> | undefined;
    if (claimsKind) {
      const t0 = Date.now();
      try {
        const num = normalizePatentNumber(number);
        const xml = await fetchClaimsXml(num, claimsKind);
        const parsed = parseClaimsXml(xml);
        const en = englishOrFirst(parsed.sets);
        let pages: unknown = null;
        try {
          pages = await getDocumentPages(num, claimsKind);
        } catch (e) {
          pages = { error: e instanceof EpoError ? `${e.code}: ${e.message}` : (e as Error).message };
        }
        claims = {
          ok: true,
          publication: `EP${num.number}${claimsKind}`,
          ms: Date.now() - t0,
          languagesDelivered: parsed.sets.map((st) => st.lang),
          shown: en
            ? {
                lang: en.lang,
                claims: en.claims.length,
                independent: en.claims.filter((c) => c.independent).map((c) => c.number),
                inlineImages: en.images.length,
                claim1Start: en.claims[0]?.text.slice(0, 120) ?? null,
              }
            : null,
          // Raw markup around inline images, to verify how the EPO encodes them.
          imageMarkupSamples: [...xml.matchAll(/.{0,80}<[^>]*\bimg\b[^>]*>.{0,40}/gi)].slice(0, 3).map((m) => m[0]),
          documentPages: pages,
        };
      } catch (e) {
        claims = e instanceof EpoError ? { ok: false, code: e.code, message: e.message, details: e.details ?? null } : { ok: false, message: (e as Error).message };
      }
    }
    const familyMode = req.nextUrl.searchParams.get("family");
    let family: Record<string, unknown> | undefined;
    if (familyMode === "latin" || familyMode === "canada" || familyMode === "all") {
      const t0 = Date.now();
      try {
        const fam = await getFamilyWithLegal(normalizePatentNumber(number));
        const byCountry: Record<string, { members: number; withLegalEvents: number; legalEvents: number }> = {};
        for (const m of fam.members) {
          const c = m.publication.country ?? "?";
          const e = (byCountry[c] ??= { members: 0, withLegalEvents: 0, legalEvents: 0 });
          e.members++;
          e.legalEvents += m.legal.length;
          if (m.legal.length) e.withLegalEvents++;
        }
        const regionOf = (c: string | null) => (familyMode === "canada" ? c === "CA" : !!c && c in LATIN_AMERICA);
        const latin = fam.members.filter((m) => (familyMode === "canada" ? regionOf(m.publication.country) : isLatin(m)));
        family = {
          ok: true,
          ms: Date.now() - t0,
          familyMembers: fam.members.length,
          totalResultCount: fam.totalResultCount,
          latinCountriesFound: [...new Set(latin.map((m) => m.publication.country as string))].map((c) => `${c} ${LATIN_AMERICA[c] ?? (c === "CA" ? "Canada" : "")}`),
          latinMembers: latin.map((m) => ({
            publication: `${m.publication.country}${m.publication.docNumber}${m.publication.kind ?? ""}`,
            published: m.publication.date,
            application: m.application ? `${m.application.country}${m.application.docNumber}` : null,
            filed: m.application?.date ?? null,
            legalEvents: m.legal.length,
            events: m.legal
              .slice()
              .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""))
              .map((l) => `${l.date ?? "????-??-??"} ${l.code} ${l.influence?.trim() ?? ""} ${l.description ?? ""}`.replace(/\s+/g, " ").trim()),
            // Raw INPADOC lines of the latest event, to see how each office words its events.
            latestRaw: m.legal.at(-1)?.text.slice(0, 3) ?? [],
          })),
          ...(familyMode === "all" ? { countries: byCountry } : {}),
        };
      } catch (e) {
        family = e instanceof EpoError ? { ok: false, code: e.code, message: e.message, details: e.details ?? null } : { ok: false, message: (e as Error).message };
      }
    }
    const q = lastQuotaObservation();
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
            publications: raw.publications.map((p) => `${p.country ?? ""}${p.docNumber ?? ""}${p.kind ?? ""} ${p.date ?? ""}${p.gazette ? ` (${p.gazette})` : ""}`),
          },
          ...(claims ? { claims } : {}),
          ...(family ? { family } : {}),
          quotaHeaders: q
            ? { weekUsedBytes: q.weekUsedBytes, weekQuotaBytes: q.weekQuotaBytes, hourUsedBytes: q.hourUsedBytes, hourQuotaBytes: q.hourQuotaBytes }
            : "not reported in the last response",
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
