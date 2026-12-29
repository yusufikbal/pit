import "server-only";
import { EpoError } from "../epo/errors";
import { withBrazil } from "../brazil/inpiStore";
import { withUae } from "../gulf/ipdlStore";
import { buildLatinResult, type LatinResult } from "../latin/buildLatin";
import { normalizePatentNumber, type PublicationNumber } from "../patentNumber";
import type { ApiErrorBody, PatentResult } from "../types";
import { epFromRegister, epOfFamily, getFamilyWithLegal } from "./familyService";
import { addOrangeBook, anchorOf } from "./latinService";
import { getPatent } from "./patentService";

export type GlobalRegion = "turkey" | "europe" | "us" | "canada" | "latin" | "saudi" | "east";
export const GLOBAL_REGIONS: GlobalRegion[] = ["turkey", "europe", "us", "canada", "latin", "saudi", "east"];

/** Time a search may spend on the UAE patent register. */
const UAE_BUDGET = 20_000;

type Part<T> = { ok: true; data: T } | { ok: false; error: ApiErrorBody };

export interface GlobalResult {
  number: string;
  /** For a WO or national number: the EP publication of the family used for Europe. */
  ep: string | null;
  regions: GlobalRegion[];
  turkey?: Part<LatinResult>;
  saudi?: Part<LatinResult>;
  europe?: Part<PatentResult>;
  us?: Part<LatinResult>;
  canada?: Part<LatinResult>;
  latin?: Part<LatinResult>;
  /** Eastern European national and Eurasian (EA) members. */
  east?: Part<LatinResult>;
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
 * Global Patent Search: the selected regions for one EP, WO or national number in a single
 * request. The INPADOC family is retrieved once and shared by the US, Canada and Latin America;
 * for a WO or national number it also gives the EP publication for Europe.
 */
export async function getGlobal(num: PublicationNumber, regions: GlobalRegion[]): Promise<GlobalResult> {
  const want = (r: GlobalRegion) => regions.includes(r);
  const needFamily = want("turkey") || want("saudi") || want("us") || want("canada") || want("latin") || want("east") || (want("europe") && num.country !== "EP");
  const family = needFamily
    ? await getFamilyWithLegal(num).then(
        (fam) => ({ ok: true as const, fam }),
        (e) => ({ ok: false as const, error: toError(e, "No patent family was found for this number in the EPO database.") }),
      )
    : undefined;

  const ep = num.country === "EP" ? num.display : family?.ok ? (epOfFamily(family.fam) ?? (want("europe") ? await epFromRegister(family.fam, num) : null)) : null;
  const europe: Promise<Part<PatentResult> | undefined> = !want("europe")
    ? Promise.resolve(undefined)
    : !ep
      ? Promise.resolve({ ok: false, error: { code: "PATENT_NOT_FOUND", message: `No European patent (EP) in the family of ${num.display}.` } })
      : getPatent(normalizePatentNumber(ep), ep).then(
          (data): Part<PatentResult> => ({ ok: true, data }),
          (e): Part<PatentResult> => ({ ok: false, error: toError(e, "No European Patent Register record was found for this number.") }),
        );

  const now = new Date();
  const region = async (r: "turkey" | "us" | "canada" | "latin" | "saudi" | "east"): Promise<Part<LatinResult> | undefined> => {
    if (!want(r) || !family) return undefined;
    if (!family.ok) return { ok: false, error: family.error };
    const anchor = anchorOf(num, family.fam);
    const uae = r === "saudi" ? await withUae(family.fam, anchor, Date.now() + UAE_BUDGET) : null;
    const fam = r === "latin" ? await withBrazil(family.fam) : (uae?.fam ?? family.fam);
    const data = buildLatinResult(fam, num.display, anchor, now, r);
    if (uae) data.uae = uae.check;
    if (r === "us") await addOrangeBook(data);
    return { ok: true, data };
  };
  const [turkey, eu, us, canada, latin, saudi, east] = await Promise.all([
    region("turkey"),
    europe,
    region("us"),
    region("canada"),
    region("latin"),
    region("saudi"),
    region("east"),
  ]);
  return { number: num.display, ep, regions, turkey, europe: eu, us, canada, latin, saudi, east, retrievedAt: now.toISOString() };
}
