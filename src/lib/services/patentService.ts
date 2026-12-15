import "server-only";
import { TtlCache } from "../epo/cache";
import { opsGet } from "../epo/client";
import { demoModeEnabled, REGISTER_CACHE_TTL_MS } from "../epo/config";
import { EpoError } from "../epo/errors";
import { parseRegisterXml, RegisterParseError } from "../epo/registerParser";
import { getDemo } from "../demo";
import type { NormalizedPatentNumber } from "../patentNumber";
import type { DataQuality, PatentResult } from "../types";
import { buildPatentResult } from "./buildResult";

const cache = new TtlCache<{ xml: string; constituents: DataQuality["constituents"] }>(REGISTER_CACHE_TTL_MS);

/**
 * Retrieves Register data for an EP publication through OPS.
 *
 * One combined request (biblio,events,procedural-steps — documented as
 * combinable in the OPS reference guide). If OPS refuses the combination for
 * a reason other than not-found/auth/quota, PIT falls back to biblio only and
 * reports the missing constituents.
 */
async function fetchRegisterXml(num: NormalizedPatentNumber) {
  const cached = cache.get(num.epodoc);
  if (cached) return cached;

  const base = `/rest-services/register/publication/epodoc/${encodeURIComponent(num.epodoc)}`;
  const accept = "application/register+xml, application/xml;q=0.9";
  let constituents: DataQuality["constituents"];
  let xml: string;
  try {
    xml = (await opsGet(`${base}/biblio,events,procedural-steps`, accept)).body;
    constituents = [
      { name: "biblio", ok: true },
      { name: "events", ok: true },
      { name: "procedural-steps", ok: true },
    ];
  } catch (err) {
    // Retry with biblio only if OPS rejected the request itself (not for
    // not-found, auth, quota or outage).
    const rejectedCombination =
      err instanceof EpoError &&
      ((err.code === "EPO_API_UNAVAILABLE" && err.httpStatus !== 503) ||
        (err.code === "PATENT_NOT_FOUND" && /InvalidQuery|AmbiguousRequest/i.test(err.details ?? "")));
    if (!rejectedCombination) throw err;
    xml = (await opsGet(`${base}/biblio`, accept)).body;
    constituents = [
      { name: "biblio", ok: true },
      { name: "events", ok: false, message: err.message },
      { name: "procedural-steps", ok: false, message: err.message },
    ];
  }
  const value = { xml, constituents };
  cache.set(num.epodoc, value);
  return value;
}

export type DataMode = "live" | "demo";

export async function getPatent(num: NormalizedPatentNumber, query: string, mode: DataMode = "live"): Promise<PatentResult> {
  if (mode === "demo") {
    if (!demoModeEnabled()) {
      throw new EpoError("DEMO_DISABLED", "Demo mode is disabled on this server.", 403);
    }
    const demo = getDemo(num.epodoc);
    if (!demo) {
      throw new EpoError(
        "NOT_IN_DEMO",
        `${num.display} is not part of the demo data set. Switch to Live mode to query the European Patent Register.`,
        404,
      );
    }
    const result = buildPatentResult(demo.raw(), num, {
      query,
      dataSource: "demo",
      constituents: [{ name: "demo", ok: true, message: demo.meta.label }],
    });
    result.demo = demo.meta;
    return result;
  }

  // Live mode: real EPO data only — demo data is never substituted.
  let { xml, constituents } = await fetchRegisterXml(num);
  let raw;
  try {
    raw = parseRegisterXml(xml);
  } catch (e) {
    if (!(e instanceof RegisterParseError)) throw e;
    // The combined reply (biblio + events + procedural steps) could not be read: try the
    // bibliographic data alone and report the missing parts, instead of showing nothing.
    try {
      xml = (await opsGet(`/rest-services/register/publication/epodoc/${encodeURIComponent(num.epodoc)}/biblio`, "application/register+xml, application/xml;q=0.9")).body;
      raw = parseRegisterXml(xml);
      const why = `Combined reply not readable (${e.message})`;
      constituents = [
        { name: "biblio", ok: true },
        { name: "events", ok: false, message: why },
        { name: "procedural-steps", ok: false, message: why },
      ];
      cache.set(num.epodoc, { xml, constituents });
    } catch (e2) {
      if (e2 instanceof EpoError) throw e2;
      const detail = e2 instanceof RegisterParseError ? e2.message : e.message;
      throw new EpoError("EPO_API_UNAVAILABLE", `The EPO returned data that could not be interpreted (${detail}).`, 502, undefined, detail);
    }
  }
  // Present constituents according to what the response actually contained.
  const present = raw.constituentsPresent;
  const finalConstituents = constituents.map((c) =>
    c.ok && c.name === "events" && !present.events
      ? { ...c, message: "No events in response" }
      : c.ok && c.name === "procedural-steps" && !present.proceduralSteps
        ? { ...c, message: "No procedural steps in response" }
        : c,
  );
  return buildPatentResult(raw, num, { query, dataSource: "epo-ops", constituents: finalConstituents });
}
