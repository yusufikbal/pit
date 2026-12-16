import { formatDate } from "../dates";
import { innKey } from "../inn";
import lists from "./protectedLists.json";

/**
 * Regulatory data protection for new (small-molecule) human medicines in Latin America: the legal
 * rule and its basis. The start date (local marketing approval) is not in PIT's sources, so the
 * rule is shown, not a date. Countries PIT has no reliable rule for are left out (never guessed).
 */
export interface DataProtectionRule {
  years: number | null;
  rule: string;
  basis: string;
}

const CAFTA = "CAFTA-DR art. 15.10 (5 years for new pharmaceutical products)";

export const LA_DATA_PROTECTION: Record<string, DataProtectionRule> = {
  BR: { years: null, rule: "No regulatory data protection for human medicines", basis: "Law 10.603/2002 covers veterinary and agrochemical products only" },
  AR: { years: null, rule: "No data exclusivity period", basis: "Law 24.766: test data kept confidential; similar products may be approved" },
  MX: { years: 5, rule: "5 years from approval in Mexico", basis: "USMCA art. 20.48; COFEPRIS practice for new chemical entities" },
  CO: { years: 5, rule: "5 years from approval in Colombia", basis: "Decree 2085/2002" },
  CL: { years: 5, rule: "5 years from approval in Chile", basis: "Law 19.039 arts. 89–91" },
  PE: { years: 5, rule: "5 years from approval in Peru", basis: "Legislative Decree 1072 (2008)" },
  PA: { years: 5, rule: "5 years from approval in Panama", basis: "US–Panama TPA art. 15.10" },
  CR: { years: 5, rule: "5 years from approval in Costa Rica", basis: CAFTA },
  DO: { years: 5, rule: "5 years from approval in the Dominican Republic", basis: CAFTA },
  GT: { years: 5, rule: "5 years from approval in Guatemala", basis: CAFTA },
  HN: { years: 5, rule: "5 years from approval in Honduras", basis: CAFTA },
  SV: { years: 5, rule: "5 years from approval in El Salvador", basis: CAFTA },
  NI: { years: 5, rule: "5 years from approval in Nicaragua", basis: CAFTA },
};

type ListRow = { file: string; inn: string; product: string; start: string | null; end: string | null; status: "protected" | "under-study" };
/** "exact": the row's ingredients are exactly the record's; "contains": the row text contains every ingredient. */
type ProtectedList = { asOf: string; source: string; url: string; match?: "exact" | "contains"; rows: ListRow[] };
const LISTS = lists as Record<string, ProtectedList>;

/**
 * Data protection from a regulator's official list of protected entities (e.g. INVIMA's list under
 * Decree 2085/2002), matched by active ingredient(s). null when the country has no such list.
 */
export function protectedEntity(
  country: string,
  ingredients: string[],
): { state: "date" | "none" | "unknown"; date: string | null; source: string } | null {
  const list = LISTS[country];
  if (!list) return null;
  const want = ingredients.map(innKey).sort().join("+");
  const keys = ingredients.map(innKey);
  const rows = list.rows.filter((r) => {
    if (list.match === "contains") {
      const words = new Set(r.inn.split(/[\s,/+()]+/).map(innKey).filter(Boolean));
      const text = ` ${[...words].join(" ")} `;
      return keys.every((k) => text.includes(` ${k} `));
    }
    return r.inn.split(/\s*[+/]\s*/).map(innKey).sort().join("+") === want;
  });
  const asOf = `as of ${formatDate(list.asOf)}`;
  const granted = rows.filter((r) => r.status === "protected" && r.end).sort((a, b) => b.end!.localeCompare(a.end!));
  if (granted.length) {
    const g = granted[0];
    return { state: "date", date: g.end, source: `${list.source}, ${asOf}: ${g.start ? `${formatDate(g.start)} – ` : "until "}${formatDate(g.end!)}${g.product ? ` · ${g.product}` : ` · ${g.file}`}` };
  }
  if (rows.length) return { state: "unknown", date: null, source: `${list.source}, ${asOf}: requested, under study — 5 years from approval if granted` };
  return { state: "none", date: null, source: `Not in ${list.source}, ${asOf} (later approvals not covered)` };
}
