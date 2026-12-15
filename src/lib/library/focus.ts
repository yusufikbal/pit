import { formatDate } from "@/lib/dates";
import type { CanadaRegulatory } from "@/lib/canada/register";
import type { ListedPatent } from "@/lib/canada/patentRegister";
import type { EuProtection } from "@/lib/ema/medicines";
import type { MriProduct } from "@/lib/mri/model";
import type { SpcCountry } from "@/lib/spc/fromLegal";
import type { UsResult } from "@/lib/us/orangeBook";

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

export interface FocusInput {
  /** Row key: TR, EU, US, CA or LA-<country>. */
  key: string;
  today: string;
  /** EP number of the molecule patent (library or identified by PIT), or null. */
  moleculeEp: string | null;
  /** Granted / ended SPCs per EP of the family data (null: not loaded; undefined entry: none recorded). */
  spcByEp: Map<string, SpcCountry[]> | null;
  familyFailed: boolean;
  ema: { data: EuProtection | null; loaded: boolean; failed: boolean };
  mri: MriProduct[];
  mriFirst: MriProduct | null;
  us: { data: UsResult | null; failed: boolean };
  canada: { data: CanadaRegulatory | null; listed: ListedPatent[] | null; failed: boolean; asOf: string | null; live: boolean; lapsed?: Map<string, string | null> };
}

/** SPC or other term extension of the molecule patent in one country. */
export function extensionCell(x: FocusInput): FocusCell {
  if (x.key === "TR")
    return cell("No SPC system", "mute", [
      ["Basis", "Türkiye has no supplementary protection certificate; a patent runs at most 20 years from filing."],
    ]);
  if (x.key === "EU") {
    if (!x.moleculeEp) return cell("Molecule patent not identified", "warn", [["Basis", "Without the molecule patent PIT cannot look up its SPCs."]]);
    if (x.familyFailed) return unavailable("EPO family data (INPADOC)");
    if (!x.spcByEp) return loading;
    const spc = [...x.spcByEp.entries()].filter(([ep]) => base(ep) === base(x.moleculeEp!)).flatMap(([, s]) => s);
    const granted = spc.filter((s) => s.state === "granted");
    const ended = spc.filter((s) => s.state === "ended");
    const list = (s: SpcCountry[]) => s.map((c) => `${c.country}${c.expires ? ` (until ${show(c.expires)})` : ""}`).join(", ");
    const detail: [string, string][] = [
      ["Patent", x.moleculeEp],
      ["Source", "SPC grant events in the EPO legal-status data (INPADOC). National SPC registers are not searched."],
    ];
    if (granted.length) {
      const until = granted.map((g) => g.expires).filter((d): d is string => !!d).sort().at(-1) ?? null;
      return cell(`SPC granted · ${granted.length} ${granted.length === 1 ? "country" : "countries"}`, "ink", [...detail, ["Granted", list(granted)], ...(ended.length ? [["Ended", list(ended)] as [string, string]] : [])], until ? `until ${show(until)}` : "expiry not in the event text");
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
  return cell("No source", "mute", [["Not searched", "National term extension records (e.g. supplementary certificates for grant delays) are not available to PIT."]]);
}

/** Whether a reference product is authorised / marketed in the country. */
export function productCell(x: FocusInput): FocusCell {
  if (x.key === "EU") {
    if (x.ema.failed && !x.mri.length) return unavailable("EMA medicines data");
    if (!x.ema.loaded) return loading;
    const ref = x.ema.data?.reference ?? null;
    const detail: [string, string][] = [["Source", "EMA medicines data (centrally authorised) · uploaded MRI exports (decentralised / mutual recognition)"]];
    if (ref)
      return cell(`Authorised ${show(ref.authorised)}`, "ink", [
        ...detail,
        ["Reference medicine", `${ref.name}${ref.holder ? ` · ${ref.holder}` : ""} · ${ref.status}`],
        ["EMA medicines", `${x.ema.data!.medicines.length} (${x.ema.data!.generics} generic / biosimilar)`],
        ...(x.mri.length ? [["MRI products", String(x.mri.length)] as [string, string]] : []),
      ], `${ref.name}${x.ema.data!.generics ? ` · ${x.ema.data!.generics} generic` : ""}`);
    if (x.mriFirst) return cell(`Authorised ${show(x.mriFirst.date)}`, "ink", [...detail, ["First MRI product", `${x.mriFirst.name} · ${x.mriFirst.procedure ?? ""}`], ["MRI products", String(x.mri.length)]], `${x.mriFirst.name} (MRI)`);
    if (x.ema.data?.medicines.length) return cell("Generics only", "ink", [...detail, ["EMA medicines", x.ema.data.medicines.map((m) => m.name).join(", ")]]);
    return cell("Not found", "mute", [...detail, ["Result", "No EU authorisation with these substances in the EMA data or the uploaded MRI exports."]]);
  }
  if (x.key === "US") {
    if (x.us.failed) return unavailable("FDA Orange Book");
    if (!x.us.data) return loading;
    const refs = x.us.data.products.filter((p) => !/^ANDA/i.test(p.application));
    const generics = x.us.data.products.length - refs.length;
    const detail: [string, string][] = [["Source", "FDA Orange Book (openFDA), products of this dosage form"]];
    if (!refs.length) return cell(generics ? "Generics only" : "Not found", generics ? "ink" : "mute", detail);
    const first = refs.map((p) => p.approval).filter((d): d is string => !!d).sort()[0] ?? null;
    return cell(first ? `Approved ${first === "pre-1982" ? "before 1982" : show(first)}` : "Approved", "ink", [
      ...detail,
      ["Reference products", refs.map((p) => `${p.brand} (${p.application}${p.marketing.length ? `, ${p.marketing.join(" / ")}` : ""})`).join("\n")],
      ...(generics ? [["Generic applications", String(generics)] as [string, string]] : []),
    ], [...new Set(refs.map((p) => p.brand))].slice(0, 2).join(", ") + (generics ? ` · ${generics} generic` : ""));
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
  if (x.key === "TR") return cell("No source", "mute", [["Not searched", "TİTCK licensed product list (no automated access)."]]);
  return cell("No source", "mute", [["Not searched", "National medicines registers of Latin America (no automated access)."]]);
}
