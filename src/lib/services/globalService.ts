import "server-only";
import { EpoError } from "../epo/errors";
import { buildLatinResult, type LatinResult } from "../latin/buildLatin";
import type { NormalizedPatentNumber } from "../patentNumber";
import type { ApiErrorBody, PatentResult } from "../types";
import { getFamilyWithLegal } from "./familyService";
import { getPatent } from "./patentService";

export type GlobalRegion = "europe" | "canada" | "latin";
export const GLOBAL_REGIONS: GlobalRegion[] = ["europe", "canada", "latin"];

type Part<T> = { ok: true; data: T } | { ok: false; error: ApiErrorBody };

export interface GlobalResult {
  number: string;
  regions: GlobalRegion[];
  europe?: Part<PatentResult>;
  canada?: Part<LatinResult>;
  latin?: Part<LatinResult>;
  retrievedAt: string;
}

function toError(e: unknown, notFound: string): ApiErrorBody {
  if (e instanceof EpoError) {
    return { code: e.code, message: e.code === "PATENT_NOT_FOUND" ? notFound : e.message, retryAfterSeconds: e.retryAfterSeconds };
  }
  console.error("[PIT] Unexpected error (global)", e);
  return { code: "INTERNAL_ERROR", message: "An unexpected error occurred." };
}

/**
 * PIT Global: the selected regions for one EP number in a single request.
 * The INPADOC family is retrieved once and shared by Canada and Latin America.
 */
export async function getGlobal(num: NormalizedPatentNumber, regions: GlobalRegion[]): Promise<GlobalResult> {
  const want = (r: GlobalRegion) => regions.includes(r);
  const needFamily = want("canada") || want("latin");
  const [europe, family] = await Promise.all([
    want("europe")
      ? getPatent(num, num.display).then(
          (data): Part<PatentResult> => ({ ok: true, data }),
          (e): Part<PatentResult> => ({ ok: false, error: toError(e, "No European Patent Register record was found for this number.") }),
        )
      : Promise.resolve(undefined),
    needFamily
      ? getFamilyWithLegal(num).then(
          (fam) => ({ ok: true as const, fam }),
          (e) => ({ ok: false as const, error: toError(e, "No patent family was found for this number in the EPO database.") }),
        )
      : Promise.resolve(undefined),
  ]);
  const now = new Date();
  const region = (r: "canada" | "latin"): Part<LatinResult> | undefined => {
    if (!want(r) || !family) return undefined;
    if (!family.ok) return { ok: false, error: family.error };
    return { ok: true, data: buildLatinResult(family.fam, num.display, num.number, now, r) };
  };
  return {
    number: num.display,
    regions,
    europe,
    canada: region("canada"),
    latin: region("latin"),
    retrievedAt: now.toISOString(),
  };
}
