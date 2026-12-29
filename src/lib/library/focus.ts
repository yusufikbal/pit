import { addMonths, formatDate } from "@/lib/dates";
import { EASTERN_EUROPE, EU_EAST } from "@/lib/epo/familyParser";
import type { CanadaRegulatory } from "@/lib/canada/register";
import type { ListedPatent } from "@/lib/canada/patentRegister";
import type { EuProtection } from "@/lib/ema/medicines";
import type { MriProduct } from "@/lib/mri/model";
import type { SpcCountry } from "@/lib/spc/fromLegal";
import type { MatchResult } from "@/lib/official/match";
import type { OfficialProduct } from "@/lib/official/model";
import type { UsResult } from "@/lib/us/orangeBook";
import { trBrand, type TrProduct } from "@/lib/turkey/titck";
import { referenceProduct, type PurpleProduct } from "@/lib/us/purpleBook";
import type { BrProduct } from "@/lib/brazil/anvisa";
import { isMarketed, type CaProduct } from "@/lib/canada/dpd";
import type { UsApplication } from "@/lib/us/drugsFda";
import type { SaProduct } from "@/lib/saudi/sfda";

/** A product in a national register, in the few fields PIT shows. */
export interface NationalProduct {
  name: string;
  holder: string | null;
  /** Registration / approval date (ISO). */
  date: string | null;
  status: string;
  detail: string;
}

/** One cell of the drug overview's focus columns, with the evidence behind it. */
export interface FocusCell {
  main: string;
  sub: string | null;
  tone: "ink" | "mute" | "warn";
  /** Source and basis, shown in the evidence drawer. */
  detail: [string, string][];
}

const cell = (main: string, tone: FocusCell["tone"], detail: [string, string][], sub: string | null = null): FocusCell => ({ main, sub, tone, detail });
const loading = cell("Loading…", "mute", [["Status", "The source is still loading."]]);
const unavailable = (source: string) => cell("Source unavailable", "warn", [["Source", `${source} could not be read just now.`]]);
const show = (d: string | null) => (d ? (/^\d{4}$/.test(d) ? d : formatDate(d)) : "date not stated");
const base = (ep: string) => ep.toUpperCase().replace(/\s/g, "").replace(/[A-Z]\d?$/, "");

/** /api/br-products: ANVISA registrations, with CMED dosage forms where priced. */
export interface BrData {
  asOf: string | null;
  source: "live" | "copy";
  products: BrProduct[];
  cmed?: { asOf: string | null; source: "live" | "copy" } | null;
  form?: string | null;
  excluded?: string[];
}

export interface FocusInput {
  /** Row key: TR, EU, US, CA or LA-<country>. */
  key: string;
  today: string;
  /** EP number of the molecule patent (library or identified by PIT), or null. */
  moleculeEp: string | null;
  /** Earliest known approval of the single substance (bounds any compound patent). */
  firstApproval?: { date: string; name: string } | null;
  /** UAE: PIT's copy of the EDE directory, matched to the record. */
  ae?: { data: { meta: { updatedAt: string | null; file: string | null; records: number } | null; result: MatchResult | null } | null; failed: boolean };
  /** Granted / ended SPCs per EP of the family data (null: not loaded; undefined entry: none recorded). */
  spcByEp: Map<string, SpcCountry[]> | null;
  familyFailed: boolean;
  ema: { data: EuProtection | null; loaded: boolean; failed: boolean };
  mri: MriProduct[];
  mriFirst: MriProduct | null;
  us: { data: UsResult | null; failed: boolean };
  /** Biologics licensed by the FDA (Drugs@FDA BLAs), for products the Orange Book does not list. */
  usBla?: { data: UsApplication[] | null; failed: boolean };
  /** FDA Purple Book (monthly file): licence type and published exclusivity dates per BLA. */
  usPurple?: { data: { edition: string | null; source: "live" | "copy"; products: PurpleProduct[] } | null; failed: boolean };
  /** Health Canada Drug Product Database products (ingredients and route matched). */
  caDpd?: { data: { products: CaProduct[]; notRead: number } | null; failed: boolean };
  /** Another national medicines register (e.g. INVIMA for Colombia), already matched to the record. */
  national?: { key: string; source: string; data: NationalProduct[] | null; failed: boolean };
  /** SFDA open data (Saudi Arabia): registered human medicines with SFDA drug type. */
  sa?: { data: { edition: string | null; files: string[]; source: "live" | "copy"; products: SaProduct[] } | null; failed: boolean };
  /** ANVISA registrations of the record's ingredients (Brazil; no dosage form in the data). */
  br?: { data: BrData | null; failed: boolean };
  /** TİTCK licensed products of the record (ingredients and dosage form matched). */
  tr?: { data: { asOf: string | null; source: "live" | "copy"; products: TrProduct[] } | null; failed: boolean };
  canada: { data: CanadaRegulatory | null; listed: ListedPatent[] | null; failed: boolean; asOf: string | null; live: boolean; lapsed?: Map<string, string | null> };
}

/** SPC or other term extension of the molecule patent in one country. */
export function extensionCell(x: FocusInput): FocusCell {
  // Eastern Europe: the EU member states have national SPCs (per country); the others are not read.
  if (x.key.startsWith("EEU-")) {
    const cc = x.key.slice(4);
    const name = EASTERN_EUROPE[cc] ?? cc;
    if (!EU_EAST.includes(cc))
      return cell("Not in PIT's sources", "mute", [
        ["Not searched", `${name}: patent term extensions for medicines are not read by PIT${cc === "RU" || cc === "BY" ? " (national and Eurasian)" : ""}.`],
      ]);
    if (!x.moleculeEp) return cell("Molecule patent not identified", "warn", [["Basis", "Without the molecule patent PIT cannot look up its SPCs."]]);
    if (x.familyFailed) return unavailable("EPO family data (INPADOC)");
    if (!x.spcByEp) return loading;
    const here = [...x.spcByEp.entries()].filter(([ep]) => base(ep) === base(x.moleculeEp!)).flatMap(([, s]) => s).filter((s) => s.country === cc);
    const detail: [string, string][] = [
      ["Patent", x.moleculeEp],
      ["Source", `SPC events for ${name} in the EPO legal-status data (INPADOC). The national SPC register is not searched. An SPC application counts as granted.`],
    ];
    const live = here.filter((s) => s.state !== "ended");
    if (live.length) return cell(live.some((s) => s.state === "granted") ? "SPC granted" : "SPC applied for", "ink", [...detail, ...live.map((s) => [s.state, `${s.country}${s.expires ? ` until ${show(s.expires)}` : ""}${s.filedOn ? ` · applied ${show(s.filedOn)}` : ""}`] as [string, string])]);
    if (here.length) return cell("SPC ended", "mute", detail);
    return cell("None on record", "mute", detail);
  }
  if (x.key.startsWith("CAM-"))
    return cell("Not in PIT's sources", "mute", [["Not searched", "Patent term adjustments / restorations of this country are not read by PIT."]]);
  if (x.key === "TR")
    return cell("No SPC system", "mute", [
      ["Basis", "Türkiye has no supplementary protection certificate; a patent runs at most 20 years from filing."],
    ]);
  if (x.key === "EU") {
    if (!x.moleculeEp) {
      const bound = x.firstApproval ? addMonths(x.firstApproval.date, 306) : null;
      if (bound && x.today && bound < x.today)
        return cell("None can still run", "mute", [
          ["Basis", `First approval of the substance ${show(x.firstApproval!.date)} (${x.firstApproval!.name}). A compound patent is filed before the first approval; with an SPC it ends at most 25 years 6 months later, by ${show(bound)}.`],
          ["Molecule patent", "Number not identified (older than the sources PIT searches)"],
        ]);
      return cell("Molecule patent not identified", "warn", [["Basis", "Without the molecule patent PIT cannot look up its SPCs."]]);
    }
    if (x.familyFailed) return unavailable("EPO family data (INPADOC)");
    if (!x.spcByEp) return loading;
    const spc = [...x.spcByEp.entries()].filter(([ep]) => base(ep) === base(x.moleculeEp!)).flatMap(([, s]) => s);
    const granted = spc.filter((s) => s.state === "granted");
    const pending = spc.filter((s) => s.state === "pending");
    const ended = spc.filter((s) => s.state === "ended");
    const list = (s: SpcCountry[]) => s.map((c) => `${c.country}${c.expires ? ` (until ${show(c.expires)})` : c.filedOn ? ` (applied ${show(c.filedOn)})` : ""}`).join(", ");
    const detail: [string, string][] = [
      ["Patent", x.moleculeEp],
      ["Source", "SPC events in the EPO legal-status data (INPADOC). National SPC registers are not searched. An SPC application counts as granted."],
    ];
    if (granted.length || pending.length) {
      const until = granted.map((g) => g.expires).filter((d): d is string => !!d).sort().at(-1) ?? null;
      const n = granted.length + pending.length;
      return cell(
        `${granted.length ? "SPC granted" : "SPC applied for"} · ${n} ${n === 1 ? "country" : "countries"}`,
        "ink",
        [
          ...detail,
          ...(granted.length ? [["Granted", list(granted)] as [string, string]] : []),
          ...(pending.length ? [["Applied for (counted as granted)", list(pending)] as [string, string]] : []),
          ...(ended.length ? [["Ended", list(ended)] as [string, string]] : []),
        ],
        until ? `until ${show(until)}` : "expiry not in the event text",
      );
    }
    if (ended.length) return cell("SPC ended", "mute", [...detail, ["Ended", list(ended)]]);
    return cell("None on record", "mute", detail);
  }
  if (x.key === "US") {
    if (x.us.failed) return unavailable("FDA Orange Book");
    if (!x.us.data) return loading;
    return cell("Included in listed date", "mute", [
      ["Basis", "Orange Book patent expiry dates include a granted patent term extension (PTE). Paediatric exclusivity is listed separately."],
      ["Not searched", "USPTO PTE / PTA records"],
    ]);
  }
  if (x.key === "CA") {
    if (x.canada.failed) return unavailable("Health Canada CSP register");
    if (!x.canada.data) return loading;
    const csp = x.canada.data.csp.filter((m) => m.exact || x.canada.data!.csp.length === 1);
    const src: [string, string] = ["Source", `Health Canada CSP register${x.canada.live ? "" : " (PIT copy" + (x.canada.asOf ? ` of ${show(x.canada.asOf)}` : "") + ", live source unavailable)"}`];
    if (!csp.length) return cell("No CSP on record", "mute", [src]);
    const issued = csp.filter((m) => /issued/i.test(m.row.status ?? ""));
    const best = (issued.length ? issued : csp).map((m) => m.row).sort((a, b) => ((a.ends ?? "") < (b.ends ?? "") ? 1 : -1))[0];
    const lapsedOn = x.canada.lapsed?.get(best.patent.replace(/\D/g, ""));
    if (issued.length && x.canada.lapsed?.has(best.patent.replace(/\D/g, "")))
      return cell(`CSP until ${show(best.ends)} — effect not confirmed`, "warn", [
        src,
        [best.csp, `${best.status ?? "status not stated"} · patent ${best.patent} · ${show(best.begins)} – ${show(best.ends)}`],
        ["Conflict", `The EPO data shows patent ${best.patent} lapsed${lapsedOn ? ` on ${show(lapsedOn)}` : ""}. A CSP takes effect when the patent's term ends; whether it has effect for a lapsed patent must be checked with CIPO.`],
      ], `patent ${best.patent} lapsed${lapsedOn ? ` ${show(lapsedOn)}` : ""}`);
    return cell(
      issued.length ? `CSP until ${show(best.ends)}` : `CSP ${(best.status ?? "status not stated").toLowerCase()}`,
      issued.length ? "ink" : "warn",
      [src, ...csp.map((m) => [m.row.csp, `${m.row.status ?? "status not stated"} · patent ${m.row.patent} · ${show(m.row.begins)} – ${show(m.row.ends)}`] as [string, string])],
    );
  }
  if (x.key === "AE")
    return cell("Not in PIT's sources", "mute", [
      ["Basis", "EPO family data (incomplete for these offices), the UAE patent register (Ministry of Economy), asked for the family's PCT applications, and the few GCC patents PIT knows of. The GCC Patent Office has no automated access: its patents must be checked by hand."],
    ]);
  if (x.key === "LA-BR")
    return cell("None", "mute", [
      ["Basis", "Brazil has no supplementary certificate or patent term extension: the term is 20 years from filing. The former minimum of 10 years from grant (LPI art. 40, sole paragraph) was declared void by the Supreme Court (ADI 5529, 12.05.2021), for medicines retroactively."],
    ]);
  if (x.key === "SA")
    return cell("Possible, not in PIT's sources", "mute", [
      ["Basis", "Saudi Patent Law and its implementing regulations allow a term extension for regulatory approval delay (SFDA approval required)."],
      ["Not searched", "SAIP register (no automated access)"],
    ]);
  return cell("No source", "mute", [["Not searched", "National term extension records (e.g. supplementary certificates for grant delays) are not available to PIT."]]);
}

/** Whether a reference product is authorised / marketed in the country. */
export function productCell(x: FocusInput): FocusCell {
  // EU member states of Eastern Europe: centrally authorised products are valid in every EU state.
  if (x.key.startsWith("EEU-") && EU_EAST.includes(x.key.slice(4))) {
    const c = productCell({ ...x, key: "EU" });
    return { ...c, detail: [...c.detail, ["Scope", `EMA central authorisations are valid in ${EASTERN_EUROPE[x.key.slice(4)]}; national-only authorisations are not read.`]] };
  }
  if (x.key === "EU") {
    if (x.ema.failed && !x.mri.length) return unavailable("EMA medicines data");
    if (!x.ema.loaded) return loading;
    const ref = x.ema.data?.reference ?? null;
    const detail: [string, string][] = [["Source", "EMA medicines data"]];
    if (ref)
      return cell(`Authorised ${show(ref.authorised)}`, "ink", [
        ...detail,
        ["Reference medicine", `${ref.name}${ref.holder ? ` · ${ref.holder}` : ""} · ${ref.status}`],
        ["EMA medicines", `${x.ema.data!.medicines.length} (${x.ema.data!.generics} generic / biosimilar)`],
      ], `${ref.name}${x.ema.data!.generics ? ` · ${x.ema.data!.generics} generic` : ""}`);
    if (x.mriFirst) return cell(`Authorised ${show(x.mriFirst.date)}`, "ink", [["Source", "National authorisation"], ["First product", x.mriFirst.name]], x.mriFirst.name);
    const relying = x.ema.data?.relying ?? [];
    if (relying.length) {
      const first = [...relying].sort((a, b) => (a.medicine.authorised ?? "9").localeCompare(b.medicine.authorised ?? "9"))[0];
      return cell(
        `Authorised ${show(first.medicine.authorised)}`,
        "ink",
        [
          ["Source", "EMA medicines data; legal type from the EPAR"],
          ...relying.map((r) => [r.medicine.name, `${r.kind} medicine${r.reference ? ` · reference medicine ${r.reference} (authorised nationally, not in the EMA list)` : ""} · ${r.medicine.holder ?? ""} · ${show(r.medicine.authorised)} · ${r.medicine.status}`] as [string, string]),
          ["Note", "A hybrid / generic medicine relies on the reference medicine's data and starts no data protection of its own."],
        ],
        `${first.medicine.name} (${first.kind})`,
      );
    }
    if (x.ema.data?.medicines.length) return cell("Generics only", "ink", [...detail, ["EMA medicines", x.ema.data.medicines.map((m) => m.name).join(", ")]]);
    return cell("Not found", "mute", [...detail, ["Result", "No EU authorisation with these substances found."]]);
  }
  if (x.key === "US") {
    if (x.us.failed) return unavailable("FDA Orange Book");
    if (!x.us.data) return loading;
    const refs = x.us.data.products.filter((p) => !/^ANDA/i.test(p.application));
    const generics = x.us.data.products.length - refs.length;
    const detail: [string, string][] = [["Source", "FDA Orange Book (openFDA), products of this dosage form"]];
    // Biologics are licensed under a BLA and listed in Drugs@FDA / the Purple Book, not the Orange Book.
    const bla = x.usBla?.data ?? [];
    const purple = x.usPurple?.data?.products ?? [];
    const pref = referenceProduct(purple);
    if (!refs.length && pref) {
      const pb = x.usPurple!.data!;
      const copies = purple.filter((p) => p.licence !== "351(a)").sort((a, b) => (a.approved ?? "9").localeCompare(b.approved ?? "9"));
      const licensed = pref.firstLicensure ?? pref.approved;
      const line = (p: PurpleProduct) =>
        `${p.brands.join(", ") || p.proper} · ${p.proper} · ${p.applicant} · ${p.bla} · ${p.licence}${p.approved ? ` · ${show(p.approved)}` : ""}${p.interchangeableExclusivity ? ` · first-interchangeable exclusivity until ${show(p.interchangeableExclusivity)}` : ""}${p.marketing.length && p.marketing.every((m) => /^disc/i.test(m)) ? " · discontinued" : ""}`;
      return cell(
        licensed ? `Licensed ${show(licensed)}` : "Licensed",
        "ink",
        [
          ["Source", `FDA Purple Book, monthly data file${pb.edition ? ` (${pb.edition})` : ""}${pb.source === "copy" ? ", PIT copy" : ""}`],
          ["Reference product", `${pref.brands.join(", ") || pref.proper} · ${pref.applicant} · ${pref.bla} · 351(a)${licensed ? ` · ${pref.firstLicensure ? "date of first licensure" : "approved"} ${show(licensed)}` : ""}`],
          ["Reference product exclusivity", pref.refExclusivity ? `until ${show(pref.refExclusivity)} (published by FDA)` : "no date published by FDA in the Purple Book"],
          ...(pref.orphanExclusivity.length ? [["Orphan exclusivity", `${pref.orphanExclusivity.map(show).join(", ")} (indication-specific)`] as [string, string]] : []),
          ["Biosimilars / interchangeables", copies.length ? copies.map(line).join("\n") : "none licensed"],
        ],
        `${pref.brands[0] ?? pref.proper}${copies.length ? ` · ${copies.length} biosimilar${copies.length === 1 ? "" : "s"}` : ""}`,
      );
    }
    if (!refs.length && bla.length) {
      const list = [...bla].sort((a, b) => (a.approved ?? "9").localeCompare(b.approved ?? "9"));
      const ref = list.find((a) => a.reference) ?? list[0];
      return cell(
        ref.approved ? `Licensed ${show(ref.approved)}` : "Licensed",
        "ink",
        [
          ["Source", "Drugs@FDA (openFDA): biologics licence applications"],
          ["Reference product", `${ref.brands.join(", ")} · ${ref.application} · ${ref.sponsor ?? ""}${ref.approved ? ` · ${show(ref.approved)}` : ""}`],
          ["Licensed products", list.map((a) => `${a.brands.join(", ")} (${a.sponsor ?? "sponsor not stated"}) · ${a.application}${a.approved ? ` · ${show(a.approved)}` : ""}${a.reference ? " · reference product" : ""}`).join("\n")],
        ],
        `${ref.brands[0] ?? ""}${list.length > 1 ? ` · ${list.length - 1} more` : ""}`,
      );
    }
    if (!refs.length) return cell(generics ? "Generics only" : "Not found", generics ? "ink" : "mute", detail);
    const first = refs.map((p) => p.approval).filter((d): d is string => !!d).sort()[0] ?? null;
    return cell(first ? `Approved ${first === "pre-1982" ? "before 1982" : show(first)}` : "Approved", "ink", [
      ...detail,
      ["Reference products", refs.map((p) => `${p.brand} (${p.application}${p.marketing.length ? `, ${p.marketing.join(" / ")}` : ""})`).join("\n")],
      ...(generics ? [["Generic applications", String(generics)] as [string, string]] : []),
    ], [...new Set(refs.map((p) => p.brand))].slice(0, 2).join(", ") + (generics ? ` · ${generics} generic` : ""));
  }
  if (x.key === "CA" && x.caDpd && (x.caDpd.data || !x.caDpd.failed)) {
    if (!x.caDpd.data) return loading;
    const list = [...x.caDpd.data.products].sort((a, b) => (a.marketed ?? a.statusDate ?? "9").localeCompare(b.marketed ?? b.statusDate ?? "9"));
    const src: [string, string] = ["Source", `Health Canada Drug Product Database${x.caDpd.data.notRead ? ` (${x.caDpd.data.notRead} further products not read)` : ""}`];
    if (!list.length) return cell("Not found", "mute", [src, ["Result", "No product with these active ingredients and this route of administration."]]);
    const marketed = list.filter(isMarketed);
    const brands = (ps: CaProduct[]) => [...new Set(ps.map((p) => p.brand))];
    const line = (p: CaProduct) => `${p.brand} · DIN ${p.din} · ${p.company ?? "company not stated"} · ${p.status}${p.statusDate ? ` since ${show(p.statusDate)}` : ""}${p.marketed ? ` · first marketed ${show(p.marketed)}` : ""}`;
    const first = list[0];
    return cell(
      marketed.length ? "Marketed" : `${first.status}`,
      marketed.length ? "ink" : "mute",
      [src, ["First on record", line(first)], ["Products", list.map(line).join("\n")]],
      brands(marketed.length ? marketed : list).slice(0, 3).join(", "),
    );
  }
  if (x.key === "CA") {
    if (x.canada.failed && !x.canada.listed) return unavailable("Health Canada registers");
    if (!x.canada.data || !x.canada.listed) return loading;
    const dp = x.canada.data.dataProtection.map((m) => m.row);
    const brands = [...new Set([...dp.map((d) => d.drug), ...x.canada.listed.flatMap((p) => p.brands)])];
    const noc = dp.map((d) => d.noc).filter(Boolean).sort()[0] ?? null;
    const detail: [string, string][] = [["Source", "Health Canada Register of Innovative Drugs · Patent Register"]];
    if (!brands.length) return cell("Not found", "mute", [...detail, ["Result", "No product with these ingredients in either register. The Drug Product Database is not searched."]]);
    return cell(noc ? `Approved ${show(noc)}` : "Approved", "ink", [...detail, ["Products", brands.join(", ")]], brands.slice(0, 2).join(", "));
  }
  if (x.key === "TR") {
    if (!x.tr) return cell("No source", "mute", [["Not searched", "TİTCK licensed products list"]]);
    if (x.tr.failed && !x.tr.data) return unavailable("TİTCK licensed products list");
    if (!x.tr.data) return loading;
    const src: [string, string] = ["Source", `TİTCK licensed products list${x.tr.data.asOf ? ` of ${show(x.tr.data.asOf)}` : ""}${x.tr.data.source === "copy" ? " (PIT copy; live list unavailable)" : ""}`];
    const list = [...x.tr.data.products].sort((a, b) => (a.licensed ?? "9").localeCompare(b.licensed ?? "9"));
    if (!list.length) return cell("Not licensed", "mute", [src, ["Result", "No licensed product with these active ingredients and this dosage form."]]);
    // One line per brand and licence holder, first licensed first.
    const brands = new Map<string, { brand: string; holder: string | null; first: string | null; suspended: boolean; n: number }>();
    for (const p of list) {
      const k = `${trBrand(p.name).toLocaleUpperCase("tr")}|${p.holder}`;
      const b = brands.get(k) ?? { brand: trBrand(p.name), holder: p.holder, first: p.licensed, suspended: true, n: 0 };
      b.n++;
      b.suspended = b.suspended && p.suspended;
      if (p.licensed && (!b.first || p.licensed < b.first)) b.first = p.licensed;
      brands.set(k, b);
    }
    const rows = [...brands.values()];
    const first = rows[0];
    return cell(
      `Licensed ${first.first ? show(first.first) : ""}`.trim(),
      "ink",
      [
        src,
        ["First licensed", `${first.brand}${first.holder ? ` · ${first.holder}` : ""}${first.first ? ` · ${show(first.first)}` : ""}`],
        ["Licensed products", rows.map((b) => `${b.brand}${b.holder ? ` (${b.holder})` : ""}${b.first ? ` · ${show(b.first)}` : ""}${b.suspended ? " · licence suspended" : ""}`).join("\n")],
      ],
      rows.map((b) => b.brand).slice(0, 3).join(", "),
    );
  }
  if (x.national && x.national.key === x.key) {
    const n = x.national;
    if (n.failed && !n.data) return unavailable(n.source);
    if (!n.data) return loading;
    const src: [string, string] = ["Source", n.source];
    if (!n.data.length) return cell("Not registered", "mute", [src, ["Result", "No current registration with these active ingredients and this route."]]);
    const list = [...n.data].sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9"));
    const first = list[0];
    const line = (p: NationalProduct) => `${p.name} (${p.holder ?? "holder not stated"}) · ${p.status}${p.date ? ` · ${show(p.date)}` : ""}${p.detail ? ` · ${p.detail}` : ""}`;
    return cell(
      `Registered ${first.date ? show(first.date) : ""}`.trim(),
      "ink",
      [src, ["First registered", line(first)], ["Registered products", list.map(line).join("\n")]],
      [...new Set(list.map((p) => p.name.split(/\s+\d/)[0]))].slice(0, 3).join(", "),
    );
  }
  if (x.key === "LA-BR" && x.br) {
    if (x.br.failed && !x.br.data) return unavailable("ANVISA medicines data");
    if (!x.br.data) return loading;
    const d = x.br.data;
    const src: [string, string] = [
      "Source",
      `ANVISA open data (registered medicines)${d.asOf ? ` of ${show(d.asOf)}` : ""}${d.source === "copy" ? " (PIT copy; live file unavailable)" : ""}; dosage form from the CMED price list${d.cmed?.asOf ? ` of ${show(d.cmed.asOf)}` : ""}${d.cmed ? (d.form ? `, matched to the ${d.form} form (where no price is listed: ANVISA form code or reference product; registrations with an unknown form are kept)` : "") : " (not available: all forms listed)"}`,
    ];
    const month = (s: string) => `${s.slice(5)}.${s.slice(0, 4)}`;
    const valid = (p: BrProduct) => (p.expires ? ` · registration valid to ${month(p.expires)}` : "");
    const reference = (p: BrProduct) => (p.reference === "self" ? " · reference product" : p.reference ? ` · reference: ${p.reference}` : "");
    const form = (p: BrProduct) => (p.presentations?.length ? ` · ${p.presentations[0]}${p.presentations.length > 1 ? ` (+${p.presentations.length - 1})` : ""}` : p.groups?.length ? ` · ${p.groups.join(", ")} (${p.formBasis === "reference" ? "form of the reference product" : "ANVISA form code"})` : d.cmed ? " · form not stated" : "");
    const kind = (p: BrProduct) => p.category || p.cmedType || "category not stated";
    const excluded: [string, string][] = d.excluded?.length ? [["Other forms left out", d.excluded.join("\n")]] : [];
    const list = [...d.products].sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9"));
    const active = list.filter((p) => p.active);
    if (!list.length) return cell("Not registered", "mute", [src, ["Result", `No registration with these active ingredients${d.form && d.excluded?.length ? " in this dosage form" : ""}.`], ...excluded]);
    if (!active.length) return cell("No active registration", "mute", [src, ["Earlier registrations", list.map((p) => `${p.name} (${p.holder ?? "holder not stated"}, ${kind(p)}) · ${p.date ? show(p.date) : ""} · inactive${form(p)}`).join("\n")], ...excluded]);
    const first = active[0];
    return cell(
      `Registered ${first.date ? show(first.date) : ""}`.trim(),
      "ink",
      [
        src,
        ["First registered", `${first.name} · ${first.holder ?? "holder not stated"} · ANVISA category: ${kind(first)}${first.date ? ` · ${show(first.date)}` : ""}${valid(first)}${reference(first)}${form(first)}`],
        ["Registered products", active.map((p) => `${p.name} (${p.holder ?? "holder not stated"}) · ${kind(p)}${p.date ? ` · ${show(p.date)}` : ""}${valid(p)}${reference(p)}${form(p)}`).join("\n")],
        ...excluded,
      ],
      [...new Set(active.map((p) => p.name))].slice(0, 3).join(", ") + (active.length > 3 ? ` +${new Set(active.map((p) => p.name)).size - 3}` : ""),
    );
  }
  if (x.key === "SA" && x.sa) {
    if (x.sa.failed && !x.sa.data) return unavailable("SFDA open data");
    if (!x.sa.data) return loading;
    const src: [string, string] = [
      "Source",
      `SFDA open data — registered human medicines, local and imported${x.sa.data.edition ? ` (edition ${x.sa.data.edition})` : ""}${x.sa.data.source === "copy" ? ", PIT copy" : ""}. No approval dates; the dosage form is known only when the trade name states it.`,
    ];
    const list = x.sa.data.products;
    if (!list.length) return cell("Not in the SFDA list", "mute", [src, ["Result", "No registered product with these active ingredients in this edition."]]);
    const byBrand = new Map<string, { type: string; makers: Set<string> }>();
    for (const p of list) {
      const b = byBrand.get(p.trade) ?? { type: p.type, makers: new Set<string>() };
      if (p.manufacturer) b.makers.add(p.manufacturer);
      byBrand.set(p.trade, b);
    }
    const lines = [...byBrand.entries()].map(([t, b]) => `${t} · SFDA type: ${b.type}${b.makers.size ? ` · ${[...b.makers].join("; ")}` : ""}`);
    const reference = [...byBrand.entries()].filter(([, b]) => /NCE|Biological/i.test(b.type)).map(([t]) => t);
    return cell("Registered", "ink", [src, ["Products", lines.join("\n")]], (reference.length ? reference : [...byBrand.keys()]).slice(0, 3).join(", "));
  }
  if (x.key === "SA") return cell("No source", "mute", [["Not searched", "SFDA open data not loaded."]]);
  if (x.key === "AE") {
    const src: [string, string] = ["Source", "EDE Registered Medical Product Directory — PIT's copy of the official export"];
    if (!x.ae || (!x.ae.data && !x.ae.failed)) return loading;
    if (!x.ae.data?.meta)
      return cell("No official dataset imported yet", "mute", [
        src,
        ["To add", "Data sources › United Arab Emirates › Import official data (EDE Excel / CSV export)."],
      ]);
    const m = x.ae.data.meta;
    const res = x.ae.data.result;
    const asOf: [string, string] = ["Copy", `${m.records.toLocaleString("en")} records${m.updatedAt ? `, imported ${show(m.updatedAt.slice(0, 10))}` : ""}${m.file ? ` from ${m.file}` : ""}`];
    const line = (p: OfficialProduct) =>
      `${p.product_name} · ${p.strength ?? "strength not stated"} · ${p.dosage_form ?? "form not stated"} · ${p.marketing_authorisation_holder ?? p.manufacturer ?? "holder not stated"} · registered ${p.registration_date ? show(p.registration_date) : "date not stated"} · ${p.registration_status ?? "status not stated"}`;
    const list = [...(res?.products ?? [])].sort((a, b) => (a.registration_date ?? "9").localeCompare(b.registration_date ?? "9"));
    const extra: [string, string][] = [
      ...(res?.otherForms.length ? [["Other routes (not this product)", res.otherForms.map(line).join("\n")] as [string, string]] : []),
      ...(res?.combinations.length ? [["Combinations containing it", res.combinations.map(line).join("\n")] as [string, string]] : []),
      ...(res?.candidates.length ? [["Near spellings — to review", res.candidates.map(line).join("\n")] as [string, string]] : []),
    ];
    if (!list.length) return cell("Not found in EDE", "mute", [src, asOf, ["Result", "No product with exactly these active ingredients and this route."], ...extra]);
    const active = list.filter((p) => /active|valid|registered/i.test(p.registration_status ?? "active"));
    return cell(
      `Registered · ${list.length} product${list.length === 1 ? "" : "s"}`,
      "ink",
      [src, asOf, ["Registered products", list.map(line).join("\n")], ["Earliest 'Registered On' found", `${list[0].registration_date ? show(list[0].registration_date) : "—"} (${list[0].product_name}) — not assumed to be the first UAE authorisation`], ...extra],
      `${[...new Set(active.map((p) => p.product_name))].slice(0, 2).join(", ")}${active.length > 2 ? ` +${active.length - 2}` : ""}`,
    );
  }
  return cell("No source", "mute", [["Not searched", "National medicines register of this country (no automated access yet)."]]);
}
