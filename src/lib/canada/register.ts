/**
 * Health Canada registers for human-use drugs:
 *  - Register of Innovative Drugs: data protection (8 years from the Notice of
 *    Compliance, +6 months with a paediatric extension; no generic filing for 6 years).
 *  - Register of Certificates of Supplementary Protection (CSP) and Applications.
 *
 * Read from the HTML tables on canada.ca; a dated snapshot (taken from the
 * registers' PDF versions) is used when the pages cannot be read.
 */
import { normalizeIngredient, sameIngredient } from "../library/search";

export const HC_RICD_URL =
  "https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/register-innovative-drugs.html";
export const HC_CSP_URL =
  "https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/register-certificates.html";
export const CIPO_PATENT_URL = (n: string) => `https://www.ic.gc.ca/opic-cipo/cpd/eng/patent/${n}/summary.html`;

export interface InnovativeDrug {
  ingredients: string;
  submission: string;
  drug: string;
  manufacturer: string;
  /** Other products containing the ingredient (as written), or null. */
  variations: string | null;
  /** Notice of Compliance date. */
  noc: string;
  /** End of the 6-year period in which no generic submission may be filed. */
  noFile: string;
  pediatric: boolean;
  /** Data protection ends. */
  ends: string;
  /** Listed under "Active" (true) or "Expired" (false) data protection period. */
  active: boolean;
}

export interface CspEntry {
  csp: string;
  ingredients: string;
  nds: string;
  /** Canadian patent number the CSP is based on. */
  patent: string;
  patentExpiry: string | null;
  /** Issued / Pending / Refused / Withdrawn. */
  status: string | null;
  begins: string | null;
  ends: string | null;
}

export interface HcRegisters {
  innovativeDrugs: { asOf: string | null; rows: InnovativeDrug[] };
  csp: { asOf: string | null; rows: CspEntry[] };
  /** "live": read from canada.ca now; "snapshot": the copy shipped with PIT. */
  source: "live" | "snapshot";
  retrievedAt: string | null;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/* ------------------------------------------------------------------ */
/* HTML                                                                */
/* ------------------------------------------------------------------ */

function decode(s: string): string {
  return s
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Cell text: line breaks kept as "\n", footnote references removed, spaces collapsed. */
function cellText(html: string): string {
  return decode(
    html
      .replace(/<sup[\s\S]*?<\/sup>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li)>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

interface HtmlTable {
  /** Caption, or the nearest heading before the table. */
  context: string;
  head: string[];
  rows: string[][];
}

export function htmlTables(html: string): HtmlTable[] {
  const out: HtmlTable[] = [];
  const re = /<table\b[\s\S]*?<\/table>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const t = m[0];
    const before = html.slice(Math.max(0, m.index - 20000), m.index);
    const headings = [...before.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi)];
    const caption = /<caption\b[^>]*>([\s\S]*?)<\/caption>/i.exec(t)?.[1];
    const context = cellText(caption ?? headings.at(-1)?.[1] ?? "").replace(/\n/g, " ");
    const rows = [...t.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) =>
      [...r[1].matchAll(/<t([hd])\b[^>]*>([\s\S]*?)<\/t\1>/gi)].map((c) => cellText(c[2])),
    );
    const hi = rows.findIndex((r) => r.length > 2);
    if (hi < 0) continue;
    out.push({ context, head: rows[hi].map((h) => h.replace(/\n/g, " ").toLowerCase()), rows: rows.slice(hi + 1).filter((r) => r.length > 2) });
  }
  return out;
}

const col = (head: string[], ...keys: string[]) => head.findIndex((h) => keys.every((k) => h.includes(k)));
const oneLine = (s: string | undefined) => (s ?? "").replace(/\n/g, " ").trim();
const date = (s: string | undefined) => {
  const v = oneLine(s);
  return ISO.test(v) ? v : null;
};

/** Register of Innovative Drugs, human use (active and expired tables). */
export function parseInnovativeDrugsHtml(html: string): InnovativeDrug[] {
  const out: InnovativeDrug[] = [];
  for (const t of htmlTables(html)) {
    const ctx = t.context.toLowerCase();
    if (!ctx.includes("human") || ctx.includes("veterinary")) continue;
    const h = t.head;
    const c = {
      ing: col(h, "ingredient"),
      sub: col(h, "submission"),
      drug: col(h, "innovative"),
      man: col(h, "manufacturer"),
      vars: col(h, "containing"),
      noc: col(h, "compliance"),
      noFile: col(h, "no file"),
      ped: col(h, "pediatric"),
      ends: col(h, "protection", "end"),
    };
    if (c.ing < 0 || c.sub < 0 || c.noc < 0 || c.ends < 0) continue;
    for (const r of t.rows) {
      const noc = date(r[c.noc]);
      const ends = date(r[c.ends]);
      if (!noc || !ends) continue;
      const vars = r[c.vars]?.split("\n").map((s) => s.trim()).filter((s) => s && s !== "N/A") ?? [];
      out.push({
        ingredients: oneLine(r[c.ing]),
        submission: oneLine(r[c.sub]),
        drug: oneLine(r[c.drug]),
        manufacturer: oneLine(r[c.man]),
        variations: vars.length ? vars.join(", ") : null,
        noc,
        noFile: date(r[c.noFile]) ?? "",
        pediatric: /^yes/i.test(oneLine(r[c.ped])),
        ends,
        active: !ctx.includes("expired"),
      });
    }
  }
  return out;
}

/** Register of Certificates of Supplementary Protection, human use. */
export function parseCspHtml(html: string): CspEntry[] {
  const out: CspEntry[] = [];
  for (const t of htmlTables(html)) {
    const ctx = t.context.toLowerCase();
    if (!ctx.includes("human") || ctx.includes("veterinary")) continue;
    const h = t.head;
    const c = {
      id: col(h, "application number"),
      ing: col(h, "ingredient"),
      nds: col(h, "submission"),
      patent: col(h, "patent number"),
      expiry: col(h, "patent expiry"),
      status: col(h, "status"),
      begins: col(h, "begins"),
      ends: col(h, "ends"),
    };
    if (c.id < 0 || c.ing < 0 || c.patent < 0 || c.ends < 0) continue;
    for (const r of t.rows) {
      const id = oneLine(r[c.id]);
      if (!/^\d{5,7}$/.test(id)) continue;
      out.push({
        csp: id,
        ingredients: oneLine(r[c.ing]),
        nds: oneLine(r[c.nds]),
        patent: oneLine(r[c.patent]).replace(/\D/g, ""),
        patentExpiry: date(r[c.expiry]),
        status: oneLine(r[c.status]) || null,
        begins: date(r[c.begins]),
        ends: date(r[c.ends]),
      });
    }
  }
  return out;
}

/** "Date modified" of a canada.ca page. */
export function pageModified(html: string): string | null {
  const m = /<time[^>]*property="dateModified"[^>]*>\s*(\d{4}-\d{2}-\d{2})/i.exec(html) ?? /Date modified:?[\s\S]{0,200}?(\d{4}-\d{2}-\d{2})/i.exec(html);
  return m?.[1] ?? null;
}

/* ------------------------------------------------------------------ */
/* Matching                                                            */
/* ------------------------------------------------------------------ */

/** Ingredients written in a register cell: "a / b", "a, b"; salts in parentheses removed. */
export function registerIngredients(cell: string): string[] {
  return cell
    .replace(/\((?:as|supplied as|also known as)?[^()]*\)/gi, " ")
    .split(/\s*\/\s*|,\s*/)
    .map((s) => s.trim())
    .filter((s) => normalizeIngredient(s).length >= 3);
}

export interface RegisterMatch<T> {
  row: T;
  /** The row has exactly the record's ingredients. */
  exact: boolean;
}

function match<T extends { ingredients: string }>(ingredients: string[], rows: T[]): RegisterMatch<T>[] {
  const out: RegisterMatch<T>[] = [];
  for (const row of rows) {
    const parts = registerIngredients(row.ingredients);
    const hits = parts.filter((p) => ingredients.some((i) => sameIngredient(i, p)));
    if (!hits.length) continue;
    out.push({ row, exact: hits.length === parts.length && parts.length === ingredients.length });
  }
  return out.sort((a, b) => Number(b.exact) - Number(a.exact));
}

export interface CanadaRegulatory {
  /** Data protection rows for the record's ingredients (each ingredient is registered on its own). */
  dataProtection: RegisterMatch<InnovativeDrug>[];
  csp: RegisterMatch<CspEntry>[];
  /** Record ingredients with no data protection row. */
  notListed: string[];
}

export function canadaRegulatory(ingredients: string[], reg: HcRegisters): CanadaRegulatory {
  const dataProtection = match(ingredients, reg.innovativeDrugs.rows);
  const csp = match(ingredients, reg.csp.rows);
  const notListed = ingredients.filter(
    (i) => !dataProtection.some((m) => registerIngredients(m.row.ingredients).some((p) => sameIngredient(i, p))),
  );
  return { dataProtection, csp, notListed };
}

export function validRegisters(ricd: InnovativeDrug[], csp: CspEntry[]): boolean {
  return ricd.length >= 200 && csp.length >= 50 && ricd.every((r) => ISO.test(r.ends));
}
