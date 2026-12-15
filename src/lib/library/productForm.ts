/**
 * Pharmaceutical product identity at the level PIT needs it: the route group of a dosage form.
 * "Semaglutide - Injection" and "Semaglutide - Tablet" are different products: official listings
 * (FDA Orange Book) are matched to the record's group, so tablet patents and exclusivities are not
 * applied to the injection (case 14). Without a stated form, nothing is filtered.
 */
import type { UsResult } from "../us/orangeBook";
import type { LibraryRecord } from "./model";

export type RouteGroup = "oral" | "injectable" | "topical" | "inhalation" | "ophthalmic" | "nasal" | "rectal-vaginal" | "transdermal";

const GROUPS: [RouteGroup, RegExp][] = [
  ["injectable", /\b(injections?|injectable|infusion|subcutaneous|intravenous|intramuscular|intravitreal|intrathecal|parenteral|iv|sc|im|pen|vial|depot|implant)\b/i],
  ["inhalation", /\b(inhalation|inhaler|inhal\w*|nebuli\w*|respiratory)\b/i],
  ["nasal", /\b(nasal)\b/i],
  ["ophthalmic", /\b(ophthalmic|eye drops?|intraocular)\b/i],
  ["transdermal", /\b(transdermal|patch)\b/i],
  ["rectal-vaginal", /\b(rectal|vaginal|suppositor\w*)\b/i],
  ["topical", /\b(topical|cream|gel|ointment|lotion|foam|cutaneous)\b/i],
  ["oral", /\b(oral|tablets?|capsules?|sachets?|syrup|film[- ]coated|chewable|orally|buccal|sublingual|granules)\b/i],
];

/** The route group of a free-text form ("solution · subcutaneous", "tablet · oral", "Injection"). */
export function routeGroup(text: string): RouteGroup | null {
  for (const [g, re] of GROUPS) if (re.test(text)) return g;
  return null;
}

/** The record's product form, from the dosage form written in its title ("Ruxolitinib - Cream"). */
export function recordRouteGroup(r: Pick<LibraryRecord, "aliases" | "title">): RouteGroup | null {
  for (const a of r.aliases) {
    const g = routeGroup(a);
    if (g) return g;
  }
  const afterDash = /\s[-–]\s(.+)$/.exec(r.title)?.[1];
  return afterDash ? routeGroup(afterDash) : null;
}

/**
 * Orange Book products of the record's route group only, with their patents and exclusivities.
 * A patent listed for both an injectable and an oral product stays (a shared molecule patent).
 * `excluded` names the products left out, so the page can say so.
 */
export function forRouteGroup(us: UsResult, group: RouteGroup | null): UsResult & { excluded: string[] } {
  if (!group) return { ...us, excluded: [] };
  const keep = us.products.filter((p) => !p.forms?.length || p.forms.some((f) => routeGroup(f) === group));
  const excluded = us.products.filter((p) => !keep.includes(p)).map((p) => `${p.brand} (${(p.forms ?? []).join(", ")}, ${p.application})`);
  const numbers = new Set(keep.flatMap((p) => (p.patents ?? []).map((x) => x.number)));
  const codes = new Set(keep.flatMap((p) => (p.exclusivities ?? []).map((x) => `${x.code}|${x.expires}`)));
  return {
    ...us,
    products: keep,
    patents: us.patents.filter((p) => numbers.has(p.number)),
    exclusivities: us.exclusivities.filter((x) => codes.has(`${x.code}|${x.expires}`)),
    excluded,
  };
}
