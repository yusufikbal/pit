/**
 * FDA Purple Book: licensed biological products, from FDA's monthly data download
 * (purplebooksearch.fda.gov/downloads, a CSV under www.accessdata.fda.gov). It gives, per BLA,
 * the licence type (351(a) reference / originator, 351(k) biosimilar or interchangeable) and the
 * exclusivity dates FDA has determined: reference product exclusivity, first interchangeable
 * exclusivity and orphan exclusivity. An empty date means FDA has published none — not that
 * there is none.
 */
import { CsvStream } from "../brazil/anvisa";
import { innKey } from "../inn";

export const PURPLE_BOOK_DOWNLOADS = "https://purplebooksearch.fda.gov/downloads";

export interface PurpleProduct {
  bla: string;
  applicant: string;
  /** Proprietary (brand) names. */
  brands: string[];
  /** Proper name as written ("adalimumab-afzb"). */
  proper: string;
  /** "351(a)", "351(k) Biosimilar" or "351(k) Interchangeable". */
  licence: string;
  /** Earliest approval date of the BLA's products (ISO). */
  approved: string | null;
  firstLicensure: string | null;
  refExclusivity: string | null;
  interchangeableExclusivity: string | null;
  orphanExclusivity: string[];
  /** For 351(k): the reference product's proper and proprietary names. */
  reference: string | null;
  forms: string[];
  marketing: string[];
}

export interface PurpleBook {
  /** "November 2026" — the month of the FDA report. */
  edition: string | null;
  file: string | null;
  source: "live" | "copy";
  products: PurpleProduct[];
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** "June 17, 2003" → "2003-06-17". */
export function pbDate(s: string | undefined): string | null {
  const m = /^\s*([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})\s*$/.exec(s ?? "");
  if (!m) return null;
  const mo = MONTHS.indexOf(m[1].toLowerCase());
  return mo < 0 ? null : `${m[3]}-${String(mo + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

/** The newest monthly CSV linked from the downloads page. */
export function latestDownload(html: string): string | null {
  let best: { key: number; url: string } | null = null;
  for (const m of html.matchAll(/href="(https:\/\/www\.accessdata\.fda\.gov\/drugsatfda_docs\/PurpleBook\/(\d{4})\/purplebook-search-([A-Za-z]+)-data-download\.csv)"/g)) {
    const mo = MONTHS.indexOf(m[3].toLowerCase());
    if (mo < 0) continue;
    const key = Number(m[2]) * 12 + mo;
    if (!best || key > best.key) best = { key, url: m[1] };
  }
  return best?.url ?? null;
}

/**
 * Parses the monthly report. It has a "changes" section and then the full contents, each with
 * its own header row; only the full contents (the last section) are read.
 */
export function parsePurpleBook(csvText: string): { edition: string | null; products: PurpleProduct[] } {
  const rows: string[][] = [];
  const csv = new CsvStream((r) => rows.push(r), ",");
  csv.push(csvText.replace(/^\uFEFF/, ""));
  csv.end();
  const edition = /Report\s*-\s*([A-Za-z]+ \d{4})/.exec(rows[0]?.[0] ?? "")?.[1] ?? null;
  const headerAt = rows.map((r, i) => (r[0]?.trim() === "N/R/U" && r.includes("BLA Number") ? i : -1)).filter((i) => i >= 0);
  const start = headerAt[headerAt.length - 1];
  if (start === undefined) return { edition, products: [] };
  const h = rows[start].map((x) => x.trim());
  const at = (name: string) => h.indexOf(name);
  const c = {
    applicant: at("Applicant"),
    bla: at("BLA Number"),
    brand: at("Proprietary Name"),
    proper: at("Proper Name"),
    licence: at("License Type"),
    form: at("Dosage Form"),
    route: at("Route of Administration"),
    marketing: at("Marketing Status"),
    approval: at("Approval Date"),
    refProper: at("Ref. Product Proper Name"),
    refBrand: at("Ref. Product Proprietary Name"),
    first: at("Date of First Licensure"),
    inter: at("First Interchangeable Exclusivity Exp. Date"),
    refExcl: at("Ref. Product Exclusivity Exp. Date"),
    orphan: at("Orphan Exclusivity Exp. Date"),
  };
  if (Object.values(c).some((i) => i < 0)) throw new Error("Purple Book columns changed");
  const byBla = new Map<string, PurpleProduct>();
  const later = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);
  for (const r of rows.slice(start + 1)) {
    const bla = r[c.bla]?.trim();
    if (!bla || !/^\d+$/.test(bla)) continue;
    const g = (i: number) => (r[i] ?? "").trim();
    let p = byBla.get(bla);
    if (!p) {
      p = {
        bla: `BLA ${bla}`,
        applicant: g(c.applicant),
        brands: [],
        proper: g(c.proper),
        licence: g(c.licence),
        approved: null,
        firstLicensure: null,
        refExclusivity: null,
        interchangeableExclusivity: null,
        orphanExclusivity: [],
        reference: g(c.refProper) ? `${g(c.refProper)}${g(c.refBrand) ? ` (${g(c.refBrand)})` : ""}` : null,
        forms: [],
        marketing: [],
      };
      byBla.set(bla, p);
    }
    const brand = g(c.brand);
    if (brand && brand !== "N/A" && !p.brands.includes(brand)) p.brands.push(brand);
    const approved = pbDate(g(c.approval));
    if (approved && (!p.approved || approved < p.approved)) p.approved = approved;
    p.firstLicensure = p.firstLicensure ?? pbDate(g(c.first));
    p.refExclusivity = later(p.refExclusivity, pbDate(g(c.refExcl)));
    p.interchangeableExclusivity = later(p.interchangeableExclusivity, pbDate(g(c.inter)));
    const orphan = pbDate(g(c.orphan));
    if (orphan && !p.orphanExclusivity.includes(orphan)) p.orphanExclusivity.push(orphan);
    const form = [g(c.form), g(c.route)].filter(Boolean).join(" · ").toLowerCase();
    if (form && !p.forms.includes(form)) p.forms.push(form);
    const mk = g(c.marketing);
    if (mk && !p.marketing.includes(mk)) p.marketing.push(mk);
  }
  for (const p of byBla.values()) p.orphanExclusivity.sort();
  return { edition, products: [...byBla.values()] };
}

/** "adalimumab-afzb" → "adalimumab" (the four-letter FDA suffix of biological products). */
export function properCore(name: string): string {
  return name.replace(/-[a-z]{4}$/i, "").trim();
}

/** Products whose proper name (without the FDA suffix) is the record's single ingredient. */
export function purpleFor(ingredients: string[], list: PurpleProduct[]): PurpleProduct[] {
  if (ingredients.length !== 1) return [];
  const want = innKey(ingredients[0]);
  return list.filter((p) => innKey(properCore(p.proper)) === want || (p.reference && innKey(properCore(p.reference.replace(/\s*\(.*$/, ""))) === want));
}

/** The reference (351(a)) product licensed first. */
export function referenceProduct(list: PurpleProduct[]): PurpleProduct | null {
  return [...list].filter((p) => p.licence === "351(a)").sort((a, b) => (a.firstLicensure ?? a.approved ?? "9").localeCompare(b.firstLicensure ?? b.approved ?? "9"))[0] ?? null;
}
