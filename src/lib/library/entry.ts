/**
 * Generic entry per country — a PIT estimate, built like the patent library:
 * molecule patent and data protection first.
 *
 *  Molecule patent:  the patent on the active substance (with SPC / CSP where the source counts it).
 *  Data protection:  regulatory data protection of the first authorisation.
 *  Best case:        the later of the two.
 *  Worst case:       the best case, or a later restrictive patent (formulation, combination, use …).
 *                    Patents the library marks as out of scope / not infringed are not restrictive.
 *
 * Paediatric extensions are not added anywhere (US *PED listings and PED exclusivity, Canadian
 * paediatric extension): they are left for a separate review. A year-only patent end counts as 31 December.
 */
import { addMonths, formatDate } from "../dates";
import { uaeCheckText } from "../gulf/ipdl";
import type { ListedPatent } from "../canada/patentRegister";
import type { LatinApplication } from "../latin/buildLatin";
import type { CanadaRegulatory } from "../canada/register";
import type { EuProtection } from "../ema/medicines";
import type { UsResult } from "../us/orangeBook";
import type { LibraryPatent, LibraryRecord, ProtectionValue } from "./model";
import type { DrugRegionPatents } from "./regions";
import type { PatentTypeInfo } from "./patentType";
import { patentEnd } from "./status";
import { forRouteGroup, recordRouteGroup } from "./productForm";
import { futureRisk } from "../jurisdictions/futureRisk";
import { LA_DATA_PROTECTION, protectedEntity } from "../jurisdictions/dataProtection";
import type { NationalStatus } from "../epo/nationalStatus";
import type { UsStatus } from "../us/uspto";
import { PATENT_TYPE_LABEL } from "./patentType";
import { countedSpcs, spcEnd } from "../spc/fromLegal";
import { CENTRAL_AMERICA, EAPC_TARGETS, EASTERN_EUROPE, EPC_SINCE, EU_EAST } from "../epo/familyParser";

/** One protection as the sources give it. */
export interface Fact {
  /** "date": runs (or ran) until `date`; "ended": lapsed / revoked / invalid (date: when, if known); "none": the source lists none; "unknown": not in the sources. */
  state: "date" | "ended" | "none" | "unknown";
  /** ISO date or a year ("2031"). */
  date: string | null;
  /** Where it comes from, in a few words. */
  source: string;
  /**
   * A research estimate kept apart from verified values: never used for the worst case or the
   * earliest potential launch, shown only under "Research estimates".
   */
  estimate?: { date: string; basis: string };
}

/**
 * How a value is known (shown beside every date):
 * OFFICIAL     stated by an official source
 * CALCULATED   computed from official inputs with the applicable rule (e.g. filing + 20 years)
 * ESTIMATED    rests on an assumption or missing input
 * UNVERIFIED   not checked against an official source (e.g. library only)
 * CONFLICTING  sources disagree and the conflict is not resolved
 * NOT_APPLICABLE  the protection does not exist here (official rule)
 */
export type Verification =
  | "OFFICIAL"
  | "CALCULATED"
  | "ESTIMATED"
  | "UNVERIFIED"
  | "CONFLICTING"
  | "NOT_APPLICABLE"
  | "LIBRARY_ONLY"
  | "NO_RECORD"
  | "SOURCE_UNAVAILABLE"
  | "REVIEW";

/** The verification status of a fact, from where it comes from. */
export function verificationOf(f: Fact): Verification {
  const src = f.source;
  if (/conflict|effect not confirmed/i.test(src)) return "CONFLICTING";
  if (/requires manual review|texts differ/i.test(src)) return "REVIEW";
  if (f.state === "none" && /no regulatory data protection|no data exclusivity|none for human|no spc system|not applicable/i.test(src)) return "NOT_APPLICABLE";
  // Absence in a source is "no record found" — never "no patent" or "expired".
  if ((f.state === "none" || f.state === "unknown") && /no member in|no .{0,40}member in the EPO data|not in the EPO data|no record|no product in|has no .{0,30} member/i.test(src)) return "NO_RECORD";
  if (f.state === "unknown" && /not loaded|could not be read|not reachable|unavailable|no official dataset/i.test(src)) return "SOURCE_UNAVAILABLE";
  if (f.state === "unknown") return "UNVERIFIED";
  if (/may not be the originator|earliest .{0,30} found/i.test(src)) return "ESTIMATED";
  if (/at the latest|estimate|possibly|assumed|counted as in force/i.test(src)) return "ESTIMATED";
  if (/register of innovative drugs: data protection ends|orange book|protected (entities|chemical)|INVIMA ·|SRS El Salvador|INPADOC P(G25|GFP)|lapsed|MKLA|CSP register|Patent Register|Purple Book:/i.test(src)) return "OFFICIAL";
  if (/\+ ?\d+ years|filing|EPO family|EMA:|MRI:|first customs union|\(EPAR/i.test(src)) return "CALCULATED";
  if (/^Library|^Latest component/i.test(src)) return "LIBRARY_ONLY";
  return f.state === "none" || f.state === "ended" ? "OFFICIAL" : "UNVERIFIED";
}

export interface EntryCase {
  /** ISO date or a year; null with `unknown` false means generic entry is open now. */
  date: string | null;
  reason: string;
  unknown?: boolean;
  /** No date because nothing was ever on record (not because protection ended). */
  none?: boolean;
}

/** A right that could stop a generic, with PIT's assessment of it. */
export interface Blocker {
  /** Patent or application number, e.g. "EP4106724", "CA 3045912", "US 10335462". */
  id: string;
  /** What it protects (from claim 1 when read, else the library note or the source). */
  what: string;
  /** ISO date or a year. */
  end: string;
  /**
   * in-force: granted / validated / listed and in force; pending: application, counted as if granted;
   * assumed: status here not confirmed, counted as in force; related: other application of a
   * restrictive family, counted until its claims are compared; may-enter: not filed here yet, the
   * filing route is still open.
   */
  status: "in-force" | "pending" | "assumed" | "related" | "may-enter";
  note: string;
  /** Publication number that opens in PIT Patent Search. */
  link: string | null;
  /** What kind of invention it claims (from claim 1 or the library note). */
  category?: PatentCategory;
}

export type PatentCategory =
  | "Compound"
  | "Salt / polymorph"
  | "Formulation"
  | "Combination"
  | "Medical use"
  | "Dosage regimen"
  | "Process"
  | "Intermediate"
  | "Device"
  | "Other"
  | "Not classified";

/** The category of a patent from its claim-1 type label or the library's note (EN / TR words). */
export function patentCategory(what: string): PatentCategory {
  const t = what.toLocaleLowerCase("tr");
  if (/compound|molek|molecul|\bapi\b|etken madde|bile[sş]ik/.test(t)) return "Compound";
  if (/salt|crystal|kristal|polimorf|polymorph|tuz|amorf|amorph|solvat|hydrate|hidrat|sesquihydrate/.test(t)) return "Salt / polymorph";
  if (/kombinasyon|combination/.test(t)) return "Combination";
  if (/pozoloji|posology|dosage|dose|doz\b|doz |regimen|dozaj/.test(t)) return "Dosage regimen";
  if (/form[üu]lasyon|formulation|composition|tablet|partik|particle|suspension|solution|injectable|enjekte/.test(t)) return "Formulation";
  if (/medical use|for use|kullan[ıi]m|treat|tedavi|endikasyon|indication|use\b|method of treating|disease|syndrome|sendrom/.test(t)) return "Medical use";
  if (/process|proses|y[öo]ntem|preparation|synthesis|sentez|manufactur|[üu]retim/.test(t)) return "Process";
  if (/intermediate|ara [üu]r[üu]n/.test(t)) return "Intermediate";
  if (/device|cihaz|pen\b|inhaler|applicator|enjekt[öo]r|syringe/.test(t)) return "Device";
  if (/not read|restrictive patent|^$/.test(t)) return "Not classified";
  return "Other";
}

/** Categories that bind every generic of the molecule; the others depend on the generic product. */
const MOLECULE_WIDE: PatentCategory[] = ["Compound", "Salt / polymorph", "Combination"];

export interface EntryRow {
  key: string;
  country: string;
  label: string;
  molecule: Fact;
  dataProtection: Fact;
  /** EU: market protection (no generic on the market before it), separate from data protection. */
  marketProtection?: Fact;
  /** EU: orphan market exclusivity — for the orphan indication(s) only; independent of data protection. */
  orphan?: Fact;
  best: EntryCase;
  /** Worst case from confirmed rights only (granted / validated, or listed in an official patent register). */
  worst: EntryCase;
  /** Latest pending application (or possible validation) that may still restrict: a scenario, not a right. */
  pending: EntryCase | null;
  /** Latest invention that may still enter this country (PCT national phase still open): a scenario. */
  future: EntryCase | null;
  /** Rights PIT could not place: unknown status, related (not direct) family members, unverified validation. */
  unresolved: string[];
  /** Other rights still running, per layer (the molecule patent not counted). */
  counts: { confirmed: number; pending: number; future: number; unresolved: number };
  /** Every right that could still stop a generic here, latest first, each assessed by PIT. */
  blockers: Blocker[];
  /**
   * PIT's worst case: the latest date among the molecule patent, regulatory protection and all
   * blockers (pending, unconfirmed and related rights counted as if in force). null: nothing blocks.
   */
  worstCase: { date: string | null; by: string };
  /** Rights PIT checked and found not to block here (lapsed, not validated …), with the reason. */
  cleared: string[];
  /**
   * Earliest potential launch from applicable, verified constraints only: the molecule patent,
   * regulatory protection and in-force patents that bind every generic (compound, salt / polymorph,
   * combination). verified: all of them verified; provisional: a date rests on library-only or
   * estimated values; open: a critical value is unresolved — no date is given.
   */
  launch?: { date: string | null; status: "verified" | "provisional" | "open"; reason: string };
  /** Research estimates: kept apart, never in the worst case or the launch date. */
  estimates?: { what: string; date: string; basis: string }[];
}

/**
 * A later right, by layer: confirmed (granted / validated / officially listed), pending (an
 * application or validation that may still come), future (a filing route still open), unresolved
 * (status or relation unknown: listed, never turned into a date).
 */
type Layer = "confirmed" | "pending" | "future" | "unresolved";
interface Cand {
  date: string;
  reason: string;
  layer?: Layer;
  /** Unresolved because its status here is unknown (not because the relation is): keeps the worst case open. */
  statusUnknown?: boolean;
  /** Number and subject, for the blocker list (else read from `reason`). */
  id?: string;
  what?: string;
  note?: string;
  link?: string;
}

const sortKey = (d: string) => (/^\d{4}$/.test(d) ? `${d}-12-31` : d);
const latest = <T extends { date: string }>(c: T[]) => c.reduce<T | null>((m, x) => (!m || sortKey(x.date) > sortKey(m.date) ? x : m), null);

const fact = (date: string | null, source: string): Fact => (date ? { state: "date", date, source } : { state: "unknown", date: null, source });
const ended = (source: string): Fact => ({ state: "ended", date: null, source });
const none = (source: string): Fact => ({ state: "none", date: null, source });
const unknown = (source = "Not in the sources"): Fact => ({ state: "unknown", date: null, source });

function libraryFact(v: ProtectionValue, source: string): Fact {
  if (v.kind === "date" && v.date) return { state: "date", date: v.date, source: v.note ? `${source} (${v.note})` : source };
  if (v.kind === "expired") return ended(`${source}: expired`);
  if (v.kind === "invalid") return ended(`${source}: invalid`);
  if (v.kind === "na") return none(`${source}: not applicable`);
  if (v.kind === "other") return unknown(`${source}: ${v.raw}`);
  return unknown();
}

/** Best and worst case from the two facts and the other restrictive patents. */
function decide(
  molecule: Fact,
  dp: Fact,
  all: Cand[],
  today: string,
  molName = "Molecule patent",
  /** Protections that decide when a generic may be marketed, instead of data protection (EU: market protection, orphan exclusivity). */
  market?: { f: Fact; name: string }[],
): Pick<EntryRow, "best" | "worst" | "pending" | "future" | "unresolved" | "counts" | "blockers" | "worstCase" | "launch"> {
  const layer = (l: Layer) => all.filter((c) => (c.layer ?? "confirmed") === l);
  const others = layer("confirmed");
  const facts = [{ f: molecule, name: molName }, ...(market?.length ? market : [{ f: dp, name: "Data protection" }])];
  const running = facts
    .filter((x) => x.f.state === "date" && x.f.date && sortKey(x.f.date) >= today)
    .map((x) => ({ date: x.f.date!, reason: x.name }));
  const b = latest(running);
  const allKnown = facts.every((x) => x.f.state !== "unknown");
  const best: EntryCase = b
    ? { date: b.date, reason: b.reason }
    : allKnown
      ? {
          date: null,
          reason: facts.some((x) => x.f.state === "ended" || x.f.state === "date")
            ? `${molName} and regulatory protection have ended (other rights: see worst case and scenarios)`
            : `No ${molName.toLowerCase()} or regulatory protection on record`,
          none: !facts.some((x) => x.f.state === "ended" || x.f.state === "date"),
        }
      : { date: null, reason: facts.find((x) => x.f.state === "unknown")!.name + " not in the sources", unknown: true };
  const w = latest(others.filter((c) => sortKey(c.date) >= today));
  // Patents whose status in this country is not known and that would still run: PIT cannot say
  // the market is free, so the worst case stays open instead of reading "ended".
  const open = layer("unresolved").filter((c) => c.statusUnknown && sortKey(c.date) >= today);
  const lastOpen = latest(open);
  const worst: EntryCase =
    w && (best.unknown || !best.date || sortKey(w.date) > sortKey(best.date)) && !(lastOpen && sortKey(lastOpen.date) > sortKey(w.date))
      ? { date: w.date, reason: w.reason }
      : lastOpen && (best.unknown || !best.date || sortKey(lastOpen.date) > sortKey(best.date))
        ? {
            date: null,
            unknown: true,
            reason: `${open.length} ${open.length === 1 ? "patent" : "patents"} with unknown status here would run until ${/^\d{4}$/.test(lastOpen.date) ? lastOpen.date : formatDate(lastOpen.date)} (${lastOpen.reason})${w ? `; latest confirmed right ${/^\d{4}$/.test(w.date) ? w.date : formatDate(w.date)}` : best.date ? `; ${best.reason} until ${/^\d{4}$/.test(best.date) ? best.date : formatDate(best.date)}` : ""}`,
          }
        : { ...best, reason: best.unknown ? best.reason : "No later confirmed restrictive patent" };
  const scenario = (l: Layer): EntryCase | null => {
    const c = latest(layer(l).filter((x) => sortKey(x.date) >= today));
    return c ? { date: c.date, reason: c.reason } : null;
  };
  const blockers: Blocker[] = all
    .filter((c) => sortKey(c.date) >= today)
    .map((c) => {
      const l = c.layer ?? "confirmed";
      const [id, ...rest] = c.reason.split(" · ");
      const status: Blocker["status"] =
        l === "confirmed" ? "in-force" : l === "pending" ? "pending" : l === "future" ? "may-enter" : c.statusUnknown ? "assumed" : "related";
      const ref = c.id ?? id;
      return {
        id: ref,
        what: c.what ?? rest.join(" · "),
        end: c.date,
        link: c.link ?? (/^(EP|WO|US|CA|BR|MX|AR|CO|CL|PE)\s?\d/.test(ref) ? ref.replace(/\s*\(.*$/, "").replace(/\s+\+.*$/, "").replace(/\s/g, "") : null),
        status,
        note:
          c.note ??
          (status === "in-force"
            ? "In force"
            : status === "pending"
              ? "Application pending — counted as if granted"
              : status === "may-enter"
                ? "Not filed here yet — the filing route is still open"
                : status === "assumed"
                  ? "Status here not confirmed — counted as in force"
                  : "INPADOC family member (another application of the family) — counted as blocking until its claims are compared"),
      };
    })
    .sort((a, b) => sortKey(b.end).localeCompare(sortKey(a.end)))
    // One application can belong to two restrictive families: listed once (latest end, first assessment).
    .filter((b, i, list) => list.findIndex((x) => x.id === b.id) === i);
  for (const b of blockers) b.category = patentCategory(b.what);
  // Earliest potential launch: only applicable, verified constraints.
  const VERIFIED: Verification[] = ["OFFICIAL", "CALCULATED", "NOT_APPLICABLE"];
  const critical = facts.map((x) => ({ ...x, v: verificationOf(x.f) }));
  const unresolved = critical.filter((x) => x.f.state === "unknown" || ["REVIEW", "CONFLICTING", "SOURCE_UNAVAILABLE", "NO_RECORD"].includes(x.v));
  const bindAll = blockers.filter((b) => b.status === "in-force" && b.category && MOLECULE_WIDE.includes(b.category));
  const unclassified = blockers.filter((b) => b.status === "in-force" && b.category === "Not classified");
  const launchDates = [
    ...critical.filter((x) => x.f.state === "date" && x.f.date && sortKey(x.f.date) >= today).map((x) => ({ date: x.f.date!, by: x.name })),
    ...bindAll.map((b) => ({ date: b.end, by: `${b.id} (${b.category})` })),
  ].sort((a, b) => sortKey(b.date).localeCompare(sortKey(a.date)));
  const launch: EntryRow["launch"] = unresolved.length
    ? { date: null, status: "open", reason: `Not determined: ${unresolved.map((x) => `${x.name.toLowerCase()} ${x.f.state === "unknown" ? "not verified" : x.v === "CONFLICTING" ? "conflicting" : x.v === "REVIEW" ? "needs review" : x.v === "NO_RECORD" ? "has no record here" : "source unavailable"}`).join("; ")}` }
    : {
        date: launchDates[0]?.date ?? null,
        status: critical.every((x) => VERIFIED.includes(x.v) || x.f.state === "ended" && x.v !== "LIBRARY_ONLY") && !unclassified.length ? "verified" : "provisional",
        reason: launchDates[0]
          ? `${launchDates[0].by}${unclassified.length ? ` · ${unclassified.length} in-force patent(s) not classified` : ""}`
          : `No running molecule patent, regulatory protection or molecule-wide patent${unclassified.length ? ` · ${unclassified.length} in-force patent(s) not classified` : ""}`,
      };
  const own = facts.filter((x) => x.f.state === "date" && x.f.date && sortKey(x.f.date) >= today).map((x) => ({ date: x.f.date!, by: x.name }));
  const top = [...own, ...blockers.map((b) => ({ date: b.end, by: `${b.id} · ${b.what || "patent"}` }))].sort((a, b) => sortKey(b.date).localeCompare(sortKey(a.date)))[0];
  return {
    best,
    worst,
    blockers,
    worstCase: top ? { date: top.date, by: top.by } : { date: null, by: "Nothing found that would still block a generic" },
    launch,
    pending: scenario("pending"),
    future: scenario("future"),
    unresolved: layer("unresolved").map((c) => `${c.reason}${c.date ? ` (would end ${/^\d{4}$/.test(c.date) ? c.date : formatDate(c.date)})` : ""}`),
    counts: {
      confirmed: layer("confirmed").filter((c) => sortKey(c.date) >= today).length,
      pending: layer("pending").filter((c) => sortKey(c.date) >= today).length,
      future: layer("future").filter((c) => sortKey(c.date) >= today).length,
      unresolved: layer("unresolved").length,
    },
  };
}

/** The library note says the patent does not cover the product (out of scope / no infringement). */
const NOT_RESTRICTIVE = /kapsam\s*d[ıi][sş][ıi]|kapsamda\s+de[gğ]il|ihlal\s+yok|ihlal\s+(söz\s+konusu\s+)?de[gğ]il|not\s+infring|non[- ]infring|out\s+of\s+scope|not\s+covered/i;
const INFRINGED = /ihlal\s+var|infring(ed|es)\b(?!.*not)/i;
export function restrictive(p: LibraryPatent): boolean {
  if (p.flag && p.flag !== "revoked-appeal") return false;
  const s = p.subject ?? "";
  return !(NOT_RESTRICTIVE.test(s) && !INFRINGED.test(s));
}

const MOLECULE = /\b(API|molek\w*|molecul\w*|compound\w*|bile[sş]ik\w*|etken\s+madde|active\s+(substance|ingredient)|substance)\b/i;
const valueDate = (v: ProtectionValue) => (v.kind === "date" && v.date ? v.date : null);
const subject = (p: LibraryPatent) => (p.subject ? ` · ${p.subject.replace(/\s*[-–]\s*$/, "").slice(0, 48)}` : "");

const COMBINATION = /\b(kombinasyon\w*|combination\w*|combined|fixed[- ]dose|fdc)\b/i;
const FORMULATION = /\b(form[üu]lasyon\w*|formulation\w*|dosage|doz\w*|kristal\w*|crystal\w*|polimorf\w*|polymorph\w*|salt|tuz\w*|use|kullan\w*|process|y[öo]ntem\w*)\b/i;

export type MoleculeKind = "molecule" | "combination" | "component";

/** What each EP patent protects, read from its first claim: EP number without kind code → type. */
export type PatentTypes = ReadonlyMap<string, PatentTypeInfo["type"]>;

export function patentTypeMap(list: PatentTypeInfo[] | null | undefined): PatentTypes | undefined {
  if (!list) return undefined;
  return new Map(list.map((t) => [t.ep.replace(/[A-Z]\d?$/, ""), t.type]));
}

export interface MoleculeInfo {
  patent: LibraryPatent | null;
  kind: MoleculeKind;
  /** "Molecule patent", "Combination patent" or "Molecule patent (component)". */
  label: string;
  /**
   * Where the number comes from: "library" — the library notes name it (subject: molecule, API …);
   * "date" — PIT matched the library's molecule date to the end of a patent in the notes;
   * "claims" — PIT took the patent in the notes whose first claim is the compound.
   * Only "library" is the library's own statement; the others are PIT's matches.
   */
  source?: "library" | "date" | "claims";
  /** The patent the library notes name as the molecule patent, although its first claim is not the compound. */
  rejected?: { patent: LibraryPatent; type: PatentTypeInfo["type"] };
}

export const isCombination = (r: Pick<LibraryRecord, "ingredients">) => r.ingredients.length > 1;

/** The patent ending on the library's molecule date (exact date first, then the year), else null. */
function byMoleculeDate(r: LibraryRecord, list: LibraryPatent[]): LibraryPatent | null {
  const dates = [valueDate(r.eu.molecule), valueDate(r.tr.molecule)].filter((d): d is string => !!d);
  for (const d of dates) {
    const exact = list.find((p) => p.expiry.date === d || p.expiry.eu === d || p.expiry.tr === d);
    if (exact) return exact;
  }
  for (const d of dates) {
    const year = list.filter((p) => String(p.expiry.year) === d.slice(0, 4));
    const hit = year.find((p) => !FORMULATION.test(p.subject ?? "")) ?? year[0];
    if (hit) return hit;
  }
  return null;
}

const endKey = (p: LibraryPatent) => p.expiry.date ?? p.expiry.eu ?? (p.expiry.year ? `${p.expiry.year}-12-31` : "");
/** The library subject names the substance itself, not a form, use or process of it. */
const moleculeSubject = (p: LibraryPatent) => !!p.subject && MOLECULE.test(p.subject) && !FORMULATION.test(p.subject);

/** Patent types a combination's own patent can have (a composition of the actives). */
const COMBO_TYPES = new Set(["formulation", "combination", "other", "unknown"]);

/**
 * The patent behind the library's molecule-patent date. For a combination: the combination patent
 * (by subject); without one, the molecule patent of a component. For a single substance: by subject
 * (API, molecule, compound …), else the patent ending on the molecule date.
 *
 * With the patents' first claims (`types`), a patent whose claim 1 is not the compound (a
 * formulation, salt, use, process) is never the molecule patent: the compound patent named in the
 * library is taken instead, and the set-aside one is reported.
 */
export function moleculeInfo(r: LibraryRecord, types?: PatentTypes): MoleculeInfo {
  const eps = r.patents.filter((p) => p.ep);
  const typeOf = (p: LibraryPatent) => (p.ep && types ? (types.get(epKey(p.ep)) ?? "unknown") : "unknown");
  /** Claim 1 is known and is not the compound. */
  const notCompound = (p: LibraryPatent) => !!types && typeOf(p) !== "unknown" && typeOf(p) !== "compound";
  /** Patents in the notes whose claim 1 is the compound: the one ending on the molecule date, else the earliest-ending. */
  const compoundPick = (list: LibraryPatent[]) => {
    const compounds = types ? list.filter((p) => typeOf(p) === "compound") : [];
    if (!compounds.length) return null;
    return byMoleculeDate(r, compounds) ?? [...compounds].sort((a, b) => (endKey(a) || "9").localeCompare(endKey(b) || "9"))[0];
  };
  /** The molecule patent of a single substance (or of a combination's component), in order of certainty. */
  const molecule = (kind: MoleculeKind, label: string, pool: LibraryPatent[]): MoleculeInfo => {
    // 1. Named in the library. Its claim 1 not being the compound is a library error, reported.
    const named = pool.find(moleculeSubject);
    if (named && !notCompound(named)) return { patent: named, kind, label, source: "library" };
    const rejected = named ? { patent: named, type: typeOf(named) } : undefined;
    // 2. PIT: the patent ending on the library's molecule date, unless its claim 1 is not the compound.
    const dated = byMoleculeDate(r, pool.filter((p) => p !== named && !notCompound(p)));
    if (dated) return { patent: dated, kind, label, source: "date", rejected };
    // 3. PIT: a patent in the notes whose claim 1 is the compound.
    const claimed = compoundPick(pool.filter((p) => p !== named));
    if (claimed) return { patent: claimed, kind, label, source: "claims", rejected };
    return { patent: null, kind, label, rejected };
  };

  if (isCombination(r)) {
    const combos = eps.filter((p) => p.subject && COMBINATION.test(p.subject));
    const usable = types ? combos.filter((p) => COMBO_TYPES.has(typeOf(p))) : combos;
    if (usable.length) {
      const pick = byMoleculeDate(r, usable) ?? [...usable].sort((a, b) => endKey(b).localeCompare(endKey(a)))[0];
      return { patent: pick, kind: "combination", label: "Combination patent", source: "library" };
    }
    return molecule("component", "Molecule patent (component)", eps.filter((p) => !FORMULATION.test(p.subject ?? "")));
  }
  return molecule("molecule", "Molecule patent", eps);
}

export function moleculePatent(r: LibraryRecord, types?: PatentTypes): LibraryPatent | null {
  return moleculeInfo(r, types).patent;
}

/**
 * A combination without its own combination patent: the component whose molecule patent ends
 * last (from the library's single-substance records).
 */
export function latestComponent(r: LibraryRecord, components: LibraryRecord[]): { record: LibraryRecord; date: string; patent: LibraryPatent | null } | null {
  let best: { record: LibraryRecord; date: string; patent: LibraryPatent | null } | null = null;
  for (const c of components) {
    if (isCombination(c)) continue;
    const date = valueDate(c.eu.molecule) ?? valueDate(c.tr.molecule);
    if (date && (!best || date > best.date)) best = { record: c, date, patent: moleculePatent(c) };
  }
  return best;
}

/** EP number without kind code: "EP2376080B1" → "EP2376080". */
const epKey = (ep: string) => ep.replace(/[A-Z]\d?$/, "");

/** EP filing dates from the patent families, by EP number without kind code. */
export function filingDates(family: DrugRegionPatents[] | null | undefined): Map<string, string> {
  const m = new Map<string, string>();
  for (const f of family ?? []) if (f.epFiling) m.set(epKey(f.ep), f.epFiling);
  return m;
}

/**
 * A patent end written as a year only ("2034") made exact from the EP filing date + 20 years,
 * when that falls in the same year; a later year (an SPC, for example) is kept as written.
 */
export function exactEnd(end: string | null, p: LibraryPatent, filings: Map<string, string>): { end: string | null; exact: boolean } {
  if (!end || !/^\d{4}$/.test(end) || !p.ep) return { end, exact: false };
  const filed = filings.get(epKey(p.ep));
  if (!filed) return { end, exact: false };
  const term = addMonths(filed, 240);
  return term.slice(0, 4) === end ? { end: term, exact: true } : { end, exact: false };
}

function libraryOthers(
  r: LibraryRecord,
  region: "TR" | "EU",
  molecule: LibraryPatent | null,
  filings: Map<string, string> = new Map(),
  opts: { national?: Map<string, NationalStatus>; cleared?: string[]; types?: PatentTypes; notGranted?: Set<string> } = {},
): Cand[] {
  return r.patents
    .filter((p) => p !== molecule && restrictive(p) && (region === "EU" || p.tr_validity !== "invalid") && p.tr_validity !== "expired")
    .map((p) => {
      const raw = patentEnd(p, region);
      const end = exactEnd(raw && /^\d{4}(-\d{2}-\d{2})?$/.test(raw) ? raw : raw ? (/\d{4}/.exec(raw)?.[0] ?? null) : null, p, filings).end;
      const date = end;
      const id = p.ep ?? p.tr ?? p.wo ?? "Patent";
      const t = p.ep ? opts.types?.get(epKey(p.ep)) : undefined;
      const what = t && t !== "unknown" ? PATENT_TYPE_LABEL[t] : (p.subject ?? "").replace(/\s*[-–]\s*$/, "").slice(0, 60) || "Restrictive patent (library)";
      const appeal = p.flag === "revoked-appeal" ? " (revoked, under appeal)" : "";
      const appealNote = (n: string) => (appeal ? "Revoked, appeal pending — counted as if upheld" : n);
      // An EP application with no grant published in the family data: pending in Europe and in Türkiye.
      if (p.ep && opts.notGranted?.has(epKey(p.ep)))
        return date
          ? ({
              date,
              reason: `${id}${subject(p)} (application)`,
              layer: "pending",
              id,
              what,
              note: `European application, not granted yet (EPO data) — counted as if granted${region === "TR" ? " and validated in Türkiye" : ""}`,
            } as Cand)
          : null;
      if (region === "EU") return date ? ({ date, reason: `${id}${subject(p)}${appeal}`, layer: "confirmed", id, what, note: appealNote("In force (library)") } as Cand) : null;
      // Türkiye: what TÜRKPATENT reported to the EPO (annual fees, lapses) comes first; then the library.
      const nat = p.ep ? opts.national?.get(epKey(p.ep)) : undefined;
      if (nat?.state === "lapsed") {
        opts.cleared?.push(`${id} · ${what}: ${nat.neverValidated ? "not validated in Türkiye" : "lapsed in Türkiye"} (${nat.basis})`);
        return null;
      }
      if (!date) return null;
      if (nat?.state === "in-force") return { date, reason: `${id}${subject(p)}${appeal}`, layer: "confirmed", id, what, note: appealNote(`In force in Türkiye — ${nat.basis}`) } as Cand;
      if (p.tr_validity === "validated") return { date, reason: `${id}${subject(p)}${appeal}`, layer: "confirmed", id, what, note: appealNote("Validated in Türkiye (library)") } as Cand;
      if (p.tr_validity === "possibly")
        return { date, reason: `${id}${subject(p)} (may be validated)`, layer: "pending", id, what, note: "May still be validated in Türkiye — counted as if validated" } as Cand;
      return {
        date,
        reason: `${id}${subject(p)} (TR status not stated)`,
        layer: "unresolved",
        statusUnknown: true,
        id,
        what,
        note: nat ? `Turkish status not confirmed: ${nat.basis.charAt(0).toLowerCase()}${nat.basis.slice(1)} — counted as in force` : "Turkish status not confirmed — counted as in force",
      } as Cand;
    })
    .filter((c): c is Cand => !!c);
}

export interface EntryInputs {
  record: LibraryRecord;
  today: string;
  /** Regions to estimate (default: all with data). */
  regions?: ("TR" | "EU" | "US" | "CA" | "LA" | "SA" | "AE" | "CAM" | "EEU")[];
  ema?: EuProtection | null;
  /** Earliest decentralised / mutual-recognition authorisation (uploaded MRI data), not generic. */
  mriFirst?: { date: string; name: string } | null;
  family?: DrugRegionPatents[] | null;
  canada?: CanadaRegulatory | null;
  /** Freshness of the Health Canada registers: live, or PIT's earlier copy (case 13). */
  canadaFreshness?: { source: "live" | "snapshot"; asOf: string | null } | null;
  /** Health Canada Patent Register: patents listed for products with these ingredients. */
  hcPatents?: ListedPatent[] | null;
  us?: UsResult | null;
  /** Molecule patent found by PIT when the library gives only its date. */
  foundMolecule?: { ep: string; via: string | null; confidence: string } | null;
  /** For a combination: the library's records of its single components. */
  components?: LibraryRecord[];
  /** What each EP patent protects (first claim): the molecule patent must claim the compound. */
  types?: PatentTypes;
  /** USPTO file wrapper status per US application number (null: no USPTO_API_KEY). */
  usStatus?: Record<string, UsStatus> | null;
  /** First FDA licence of the reference biologic (BLA), when the Orange Book lists no product. */
  /** First-licensed reference biologic; `exclusivity` is the date FDA published in the Purple Book. */
  usBlaFirst?: { date: string; name: string; exclusivity?: string | null; firstLicensure?: boolean } | null;
  /** Earliest known approval of the (single) substance anywhere, e.g. FDA or EMA. */
  firstApproval?: { date: string; name: string } | null;
  /** UAE products matched in PIT's copy of the EDE directory (null: no dataset imported). */
  aeProducts?: { count: number; earliest: { name: string; date: string } | null; datasetDate: string | null } | null;
  /** First licence in Türkiye (TİTCK list): product and date. */
  trFirst?: { date: string; name: string } | null;
}

/** Pending: may still be granted. "undetermined" is not pending: its status is unknown. */
const PENDING = new Set(["published", "examination", "grant-intended", "refusal-appealed"]);
/** A national application that blocks, may still block, or whose status is unknown (not ended). */
const alive = (a: LatinApplication) => a.status.code === "granted" || PENDING.has(a.status.code) || a.status.code === "undetermined";
const appLabel = (a: LatinApplication) =>
  `${a.applicationNumber}${a.status.code === "granted" ? "" : a.status.code === "undetermined" ? " (status not determined)" : " (pending application)"}`;
const layerOf = (a: LatinApplication): Layer => (a.status.code === "granted" ? "confirmed" : PENDING.has(a.status.code) ? "pending" : "unresolved");
/**
 * The molecule patent in one country from its family members there (direct counterparts): the
 * latest one still alive, else the one that ended (lapsed, refused, withdrawn) with its date.
 * "none" only when the family has no member in the country at all.
 */
function counterpartFact(apps: LatinApplication[], what = "Molecule patent"): Fact | null {
  const direct = apps.filter((a) => a.relation === "direct");
  if (!direct.length) return null;
  const live = latest(direct.filter((a) => alive(a) && a.termEnd).map((a) => ({ date: a.termEnd!, a })));
  if (live) return fact(live.date, `${appLabel(live.a)} (EPO family)`);
  // A patent that was granted and ended says more than a divisional that was never granted.
  const a = direct.filter((x) => x.status.code === "lapsed" || x.status.code === "grant-cancelled").at(-1) ?? direct[direct.length - 1];
  const court = a.flags.find((x) => x.kind === "litigation" && !!x.date && !!a.status.date && x.date >= a.status.date);
  const eff = /Effective DATE\s+(\d{4})(\d{2})(\d{2})/.exec(a.lastEvent?.text.join(" ") ?? "");
  const when = eff ? `${eff[1]}-${eff[2]}-${eff[3]}` : (a.status.date ?? null);
  return {
    state: "ended",
    date: when,
    source: `${a.applicationNumber} · ${what.toLowerCase()} ${a.status.label.toLowerCase()}${when ? ` ${formatDate(when)}` : ""}: not in force (${a.national ? "" : "EPO family, "}${a.status.basis ?? "INPADOC"})${court ? ` · court action recorded ${formatDate(court.date)}, outcome not in the gazette` : ""}`,
  };
}

const MOLECULE_CATEGORY = /medicinal\s+ingredient|ingr[ée]dient|substance|compound/i;

/**
 * Later restrictive rights from the patent families: members of restrictive patents' families in
 * `country` (granted, or pending: may still be granted), and families that may still enter
 * `country` through a PCT national phase.
 */
function familyOthers(
  family: DrugRegionPatents[],
  restrictiveEps: Set<string>,
  country: string,
  pick: (f: DrugRegionPatents) => LatinApplication[],
  today: string,
  molEp: string | null = null,
  labels?: Map<string, string>,
): Cand[] {
  const out: Cand[] = [];
  const kind = (ep: string) => labels?.get(epKey(ep)) ?? "Restrictive patent";
  for (const f of family) {
    // The molecule patent's family: its related members (other priorities, e.g. new forms or uses) may restrict too.
    // Related members (another invention in the extended family, e.g. a new form or use of the
    // molecule): their claims are not those of the library patent — listed for review, no date.
    if (f.ep === molEp) {
      for (const a of pick(f))
        if (a.country === country && a.relation === "related" && alive(a) && a.termEnd)
          out.push({
            date: a.termEnd,
            reason: `${appLabel(a)} · related member of the molecule patent's family (other invention: review)`,
            layer: "unresolved",
            id: a.applicationNumber,
            link: a.publications.at(-1)?.number ?? undefined,
            what: "INPADOC family of the molecule patent (another application)",
          });
      continue;
    }
    if (!restrictiveEps.has(f.ep)) continue;
    const apps = pick(f).filter((a) => a.country === country);
    for (const a of apps) {
      if (!alive(a) || !a.termEnd) continue;
      if (a.relation === "direct")
        out.push({
          date: a.termEnd,
          reason: `${appLabel(a)} · from ${f.ep}`,
          layer: layerOf(a),
          statusUnknown: layerOf(a) === "unresolved",
          id: a.applicationNumber,
          link: a.publications.at(-1)?.number ?? undefined,
          what: `${kind(f.ep)} · ${f.ep.replace(/[A-Z]\d?$/, "")} family`,
          note: layerOf(a) === "unresolved" ? `Status in ${a.countryName} not reported to the EPO — counted as in force` : undefined,
        });
      else
        out.push({
          date: a.termEnd,
          reason: `${appLabel(a)} · related to ${f.ep} (other application: claims not compared)`,
          layer: "unresolved",
          id: a.applicationNumber,
          link: a.publications.at(-1)?.number ?? undefined,
          what: `${kind(f.ep)} · INPADOC family of ${f.ep.replace(/[A-Z]\d?$/, "")}`,
          note: a.status.code === "granted" ? "Granted · INPADOC family member — counted as blocking until its claims are compared" : a.status.code === "undetermined" ? "Status not reported · INPADOC family member — counted as in force" : "Pending · INPADOC family member — counted as if granted",
        });
    }
    const direct = apps.filter((a) => a.relation === "direct");
    if (!direct.length) {
      // Filing routes still open in this country (jurisdiction registry: per-country deadlines, PCT
      // membership on the filing date, reinstatement, Paris priority year).
      const risk = futureRisk({ family: f, country, today });
      const end = risk.potentialEnd;
      const until = risk.nextDeadline ? ` until ${formatDate(risk.nextDeadline)}` : "";
      if (end && (risk.states.includes("PCT_NATIONAL_PHASE_OPEN") || risk.states.includes("PARIS_PRIORITY_WINDOW_OPEN")))
        out.push({
          date: end.date,
          reason: `${f.ep} family may still enter ${country} (${risk.route}${until})${end.exact ? "" : " · latest possible end"}`,
          layer: "future",
          id: `${f.ep.replace(/[A-Z]\d?$/, "")} family`,
          link: f.ep,
          what: kind(f.ep),
          note: `Not filed here yet — ${risk.route}${until}${end.exact ? "" : " (latest possible end)"}`,
        });
      else if (end && (risk.states.includes("RESTORATION_POSSIBLE") || risk.states.includes("REPORTING_DELAY_POSSIBLE")))
        out.push({
          date: end.date,
          reason: `${f.ep} family: ${risk.states.includes("RESTORATION_POSSIBLE") ? `national phase reinstatement possible (exceptional)${until}` : "national entry may exist and not be reported yet"}`,
          layer: "unresolved",
        });
    }
  }
  return out;
}

export function genericEntry({ record: r, today, regions, ema, mriFirst, family, canada, canadaFreshness, hcPatents, us: usAll, foundMolecule, components, types, trFirst, usBlaFirst, usStatus, firstApproval, aeProducts }: EntryInputs): EntryRow[] {
  const want = (k: "TR" | "EU" | "US" | "CA" | "LA" | "SA" | "AE" | "CAM" | "EEU") => !regions || regions.includes(k);
  const rows: EntryRow[] = [];
  const info = moleculeInfo(r, types);
  const combo = info.kind !== "molecule";
  // A combination without its own combination patent: the latest component molecule patent.
  const comp = info.kind === "component" ? latestComponent(r, components ?? []) : null;
  const own = info.patent ?? comp?.patent ?? null;
  const found = !own && !combo && foundMolecule?.ep ? foundMolecule : null;
  const molName = info.kind === "combination" ? "Combination patent" : "Molecule patent";
  const mol: LibraryPatent | null =
    own ??
    (found
      ? r.patents.find((p) => p.ep?.replace(/[A-Z]\d?$/, "") === found.ep.replace(/[A-Z]\d?$/, "")) ?? {
          ep: found.ep,
          tr: null,
          wo: null,
          tr_validity: "unknown",
          expiry: { text: null, year: null, date: null, tr: null, eu: null, spc: false },
          flag: null,
          subject: "Molecule (found by PIT)",
          line: "",
        }
      : null);
  /** "Library · EP…" — which patent the library's molecule date belongs to. */
  const molSource = mol?.ep
    ? `Library · ${info.kind === "combination" ? "combination patent " : ""}${mol.ep}${found ? " (identified by PIT)" : info.source === "date" ? " (matched to the date by PIT)" : info.source === "claims" ? " (claim 1 compound, by PIT)" : ""}${comp ? ` (${comp.record.title})` : ""}`
    : "Library";
  /** Library value, or for a combination without a date of its own, the latest component's. */
  const libMolecule = (region: "TR" | "EU"): Fact => {
    const v = region === "TR" ? r.tr.molecule : r.eu.molecule;
    const f = libraryFact(v, molSource);
    if (f.state !== "unknown" || !comp) return f;
    const cv = region === "TR" ? comp.record.tr.molecule : comp.record.eu.molecule;
    return libraryFact(cv, `Latest component · ${comp.record.title}${comp.patent?.ep ? ` · ${comp.patent.ep}` : ""}`);
  };
  /**
   * Without an identified molecule patent: a compound patent is filed before the substance's first
   * approval and lasts at most 20 years, + 5 years extension (SPC / PTE) + 6 months paediatric.
   * When even that bound has passed, no molecule patent can still be in force.
   */
  const firstAuthBound = (f: Fact): Fact => {
    if (mol || combo || !firstApproval) return f;
    if (f.state === "date" || f.state === "none") return f;
    const bound = addMonths(firstApproval.date, 306);
    if (bound >= today) return f;
    // A research estimate only: the value itself stays as the sources give it.
    return {
      ...f,
      estimate: {
        date: bound,
        basis: `Substance first approved ${formatDate(firstApproval.date)} (${firstApproval.name}, earliest approval found); a compound patent filed before it would run at most 20 years + 5 years extension + 6 months paediatric`,
      },
    };
  };
  const row = (key: string, country: string, label: string, molecule: Fact, dp: Fact, others: Cand[], name = molName, cleared: string[] = [], estimates: NonNullable<EntryRow["estimates"]> = []) => {
    const m = firstAuthBound(molecule);
    const est = [...(m.estimate ? [{ what: name, date: m.estimate.date, basis: m.estimate.basis }] : []), ...(dp.estimate ? [{ what: "Data protection", date: dp.estimate.date, basis: dp.estimate.basis }] : []), ...estimates];
    rows.push({ key, country, label, molecule: m, dataProtection: dp, ...decide(m, dp, others, today, name), cleared, estimates: est });
  };
  // What each library patent protects: claim 1 type when read, else the library's subject note.
  const labels = new Map(
    r.patents
      .filter((p) => p.ep)
      .map((p) => {
        const t = types?.get(epKey(p.ep!));
        return [epKey(p.ep!), t && t !== "unknown" ? PATENT_TYPE_LABEL[t] : (p.subject ?? "").replace(/\s*[-–]\s*$/, "").slice(0, 60) || "Restrictive patent"] as [string, string];
      }),
  );
  const restrictiveEps = new Set(r.patents.filter((p) => p.ep && p !== mol && restrictive(p)).map((p) => p.ep!));

  // Türkiye — library (patents that may still be validated in TR count for the worst case)
  const filings = filingDates(family);
  const national = new Map((family ?? []).filter((f) => f.national?.TR).map((f) => [epKey(f.ep), f.national!.TR]));
  // Family data read without error and no B publication of the EP: still an application.
  const notGranted = new Set((family ?? []).filter((f) => !f.error && f.epFiling && f.epGrant === null).map((f) => epKey(f.ep)));
  if (want("TR")) {
    // Türkiye has no SPC: the molecule patent ends at its term (EP filing date + 20 years). When the
    // library says only "expired" or gives a year, the date is shown from the EPO filing date.
    let trMol = libMolecule("TR");
    const filed = mol?.ep ? filings.get(epKey(mol.ep)) : undefined;
    if (filed && (trMol.state === "ended" || (trMol.state === "date" && /^\d{4}$/.test(trMol.date!)))) {
      const term = addMonths(filed, 240);
      if (trMol.state === "ended" ? term < today : term.slice(0, 4) === trMol.date)
        trMol = { state: "date", date: term, source: `${trMol.source} · term: EP filing ${formatDate(filed)} + 20 years (Türkiye has no SPC)` };
    }
    // Reported to the EPO by TÜRKPATENT: a lapse before the term ends the molecule patent in Türkiye.
    const natMol = mol?.ep ? national.get(epKey(mol.ep)) : undefined;
    if (natMol?.state === "lapsed" && natMol.date && (trMol.state !== "date" || sortKey(natMol.date) < sortKey(trMol.date!)))
      trMol = { state: "date", date: natMol.date, source: `${mol!.ep} ${natMol.neverValidated ? "not validated" : "lapsed"} in Türkiye · ${natMol.basis}` };
    const cleared: string[] = [];
    const others = libraryOthers(r, "TR", mol, filings, { national, cleared, types, notGranted });
    // Data exclusivity in Türkiye: 6 years from the first authorisation in the Customs Union (EU or
    // Türkiye), limited to the patent protection period (Beşeri Tıbbi Ürünler Ruhsatlandırma Yönetmeliği).
    const cu = [
      ema?.reference?.authorised ? { date: ema.reference.authorised, name: `EU: ${ema.reference.name}` } : null,
      mriFirst ? { date: mriFirst.date, name: `EU: ${mriFirst.name}` } : null,
      trFirst ? { date: trFirst.date, name: `Türkiye: ${trFirst.name} — earliest TİTCK licence found, may not be the originator's first` } : null,
    ]
      .filter((x): x is { date: string; name: string } => !!x)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    const libDp = libraryFact(r.tr.dataProtection, "Library");
    let trDp = libDp;
    if (cu) {
      trDp = fact(addMonths(cu.date, 72), `First Customs Union authorisation (${cu.name}, ${formatDate(cu.date)}) + 6 years · limited to the patent protection period`);
      if (libDp.state === "date" && libDp.date && libDp.date !== trDp.date) trDp = { ...trDp, source: `${trDp.source} · library: ${formatDate(libDp.date)}` };
    }
    row("TR", "TR", "Türkiye", trMol, trDp, others, molName, cleared);
  }

  // Europe — three separate protections (case 11), from the first EU authorisation (EMA or MRI):
  //  data protection 8 years (a generic application may be filed after it);
  //  market protection 10 years (no generic marketed before it; + 1 year for a new indication with
  //  significant clinical benefit authorised in the first 8 years — not verified by PIT);
  //  orphan market exclusivity 10 years from the orphan authorisation, for the orphan indication only.
  // The library's date is used when the authorisation is not known, and shown when it differs.
  // EU regulatory facts and the molecule patent's EP data: the Europe row and the EU member states
  // of Eastern Europe share them.
  let euShared: { dp: Fact; market: Fact; orphan: Fact; marketFacts: { f: Fact; name: string }[]; first: { date: string; name: string } | undefined } | null = null;
  if (want("EU") || want("EEU")) {
    const lib = libraryFact(r.eu.dataProtection, "Library");
    const firsts = [
      ema?.reference?.authorised ? { date: ema.reference.authorised, name: `EMA: ${ema.reference.name}` } : null,
      mriFirst ? { date: mriFirst.date, name: `MRI: ${mriFirst.name}` } : null,
    ].filter((x): x is { date: string; name: string } => !!x);
    const first = firsts.sort((a, b) => a.date.localeCompare(b.date))[0];
    const orphan = latest((ema?.orphan ?? []).map((o) => ({ date: o.end, name: o.medicine.name, from: o.medicine.authorised })));
    let dp = lib;
    const relying = (ema?.relying ?? []).filter((x) => x.medicine.authorised).sort((a, b) => a.medicine.authorised!.localeCompare(b.medicine.authorised!))[0];
    if (first) dp = fact(addMonths(first.date, 96), `${first.name} ${formatDate(first.date)} + 8 years`);
    else if (relying)
      // A hybrid / generic application can only be filed once the reference medicine's 8-year data
      // exclusivity has ended, and it starts no protection of its own.
      dp = {
        state: "ended",
        date: null,
        source: `${relying.medicine.name} (${formatDate(relying.medicine.authorised!)}) is a ${relying.kind === "informed-consent" ? "informed-consent" : relying.kind} medicine (EPAR${relying.reference ? `; reference medicine ${relying.reference}` : ""}): no data protection of its own; the reference medicine's data exclusivity had ended before the application`,
      };
    if (dp !== lib && lib.state === "date" && lib.date && lib.date !== dp.date) dp = { ...dp, source: `${dp.source} · library: ${formatDate(lib.date)}` };
    const market: Fact = first
      ? fact(addMonths(first.date, 120), `${first.name} ${formatDate(first.date)} + 10 years (+ 1 year possible for a new indication: not verified)`)
      : unknown("First EU authorisation not known");
    const orphanFact: Fact = orphan
      ? fact(orphan.date, `Orphan market exclusivity · ${orphan.name}${orphan.from ? ` ${formatDate(orphan.from)}` : ""} + 10 years · orphan indication(s) only`)
      : ema
        ? none("No orphan authorisation (EMA)")
        : unknown("EMA data not loaded");
    let molEu = firstAuthBound(libMolecule("EU"));
    // SPC: granted or only applied for (counted as granted) on the molecule patent — the patent runs
    // until the SPC end (first EU authorisation + 15 years, at most term + 5 years).
    const molFiled = mol?.ep ? filings.get(epKey(mol.ep)) : undefined;
    const molSpc = mol?.ep ? countedSpcs((family ?? []).filter((f) => epKey(f.ep) === epKey(mol.ep!)).flatMap((f) => f.spc)) : null;
    if (molFiled && first && molSpc?.countries.length) {
      const end = spcEnd(molFiled, first.date);
      const term = addMonths(molFiled, 240);
      const later = molEu.state === "date" ? sortKey(molEu.date!) < end : molEu.state === "ended" || molEu.state === "unknown";
      if (end > term && later)
        molEu = {
          state: end < today ? "ended" : "date",
          date: end,
          source: `${mol!.ep} · ${molSpc.text}${molSpc.pendingOnly ? " — assumed granted" : ""} · SPC end: ${first.name} ${formatDate(first.date)} + 15 years, at most term (EP filing ${formatDate(molFiled)} + 20 years) + 5 years${molEu.state === "date" && molEu.date ? ` · library: ${formatDate(molEu.date)}` : ""}`,
        };
    }
    const facts = [
      { f: market, name: "Market protection" },
      ...(orphanFact.state === "date" ? [{ f: orphanFact, name: "Orphan market exclusivity (orphan indication)" }] : []),
    ];
    // Without a known authorisation, fall back to the data protection value (library) for the best case.
    const marketFacts = market.state === "unknown" ? [{ f: dp, name: "Data protection" }, ...facts.slice(1)] : facts;
    euShared = { dp, market, orphan: orphanFact, marketFacts, first };
    if (want("EU"))
    rows.push({
      key: "EU",
      country: "EU",
      label: "Europe",
      molecule: molEu,
      dataProtection: dp,
      marketProtection: market,
      orphan: orphanFact,
      ...decide(molEu, dp, libraryOthers(r, "EU", mol, filings, { types, notGranted }), today, molName, marketFacts),
      cleared: [],
      estimates: molEu.estimate ? [{ what: molName, date: molEu.estimate.date, basis: molEu.estimate.basis }] : [],
    });
  }

  // United States — FDA Orange Book; later rights also from the patent families (paediatric left out)
  if (want("US") && usAll) {
    // Products of the record's dosage form only (case 14); a patent listed for both forms stays.
    const us = forRouteGroup(usAll, recordRouteGroup(r));
    const molFamilyUs = new Set(
      (mol?.ep ? (family?.find((f) => f.ep === mol.ep)?.us ?? []) : [])
        .filter((a) => a.relation === "direct")
        .flatMap((a) => a.publications.map((p) => p.number.replace(/^US/, "").replace(/[AB]\d?$/, "").replace(/^0+/, ""))),
    );
    // US molecule patent: an Orange Book listing in the verified molecule patent's family (case 2).
    // The drug-substance flag alone does not make a patent the molecule patent.
    const inFamily = us.patents.filter((p) => p.expires && molFamilyUs.has(p.number.replace(/^0+/, "")));
    const substance = latest(inFamily.map((p) => ({ date: p.expires!, n: p.number })));
    const flagged = us.patents.filter((p) => p.substance && !inFamily.includes(p));
    const usCombo =
      combo && mol?.ep
        ? latest((family?.find((f) => f.ep === mol.ep)?.us ?? []).filter((a) => a.relation === "direct" && alive(a) && a.termEnd).map((a) => ({ date: a.termEnd!, a })))
        : null;
    // Not listed in the Orange Book: the molecule patent's US counterpart from the EPO family (term without any PTE).
    const usFamily = !usCombo && !substance && mol?.ep ? counterpartFact((family?.find((f) => epKey(f.ep) === epKey(mol.ep!))?.us ?? []).filter((a) => a.country === "US"), molName) : null;
    const molecule = usCombo
      ? fact(usCombo.date, `EPO family: ${appLabel(usCombo.a)} (${molName.toLowerCase()})`)
      : usFamily
        ? usFamily.state === "date"
          ? { ...usFamily, source: `${usFamily.source} · not listed in the Orange Book for this dosage form; term without any patent term extension` }
          : usFamily
      : !us.products.length
        ? unknown(usAll.products.length ? "No Orange Book product of this dosage form" : "No product in the Orange Book")
        : substance
          ? fact(substance.date, `Orange Book: US ${substance.n} · in the molecule patent's family (${mol?.ep})`)
          : flagged.length
            ? unknown(
                `Review: ${flagged.length} Orange Book substance patent${flagged.length === 1 ? "" : "s"} (${flagged
                  .slice(0, 3)
                  .map((p) => `US ${p.number}`)
                  .join(", ")}) not linked to a verified molecule patent family`,
              )
            : unknown("Orange Book lists no substance patent for this dosage form (unlisted patents not covered)");
    const nce = latest(us.exclusivities.filter((x) => x.code.split("-")[0] === "NCE").map((x) => ({ date: x.expires })));
    const dp =
      !us.products.length && usBlaFirst
        ? usBlaFirst.exclusivity
          ? fact(usBlaFirst.exclusivity, `Purple Book: reference product exclusivity of ${usBlaFirst.name} expires ${formatDate(usBlaFirst.exclusivity)}`)
          : fact(addMonths(usBlaFirst.date, 144), `Reference product exclusivity (BPCIA): ${usBlaFirst.firstLicensure ? "date of first licensure" : "first licensure"} of ${usBlaFirst.name} ${formatDate(usBlaFirst.date)} + 12 years`)
        : !us.products.length
          ? unknown("No Orange Book product of this dosage form")
          : nce
            ? fact(nce.date, "Orange Book: NCE exclusivity")
            : none("Orange Book: no NCE exclusivity listed");
    const listed = new Set(us.patents.map((p) => p.number));
    const others: Cand[] = us.patents
      .filter((p) => !inFamily.includes(p) && p.expires)
      .map((p) => ({ date: p.expires!, reason: `US ${p.number} · Orange Book ${p.substance ? "substance" : p.product ? "product" : "use"} patent` }));
    if (family?.length) {
      for (const c of familyOthers(family, restrictiveEps, "US", (f) => f.us, today, mol?.ep ?? null, labels))
        if (![...listed].some((n) => c.reason.includes(n))) others.push(c);
    }
    // USPTO file wrapper (when USPTO_API_KEY is set): abandoned / expired applications leave the
    // list; granted ones become confirmed rights with their term (PTA included, PTE not).
    const cleared: string[] = [];
    const checked = usStatus
      ? others.flatMap((c): Cand[] => {
          const st = c.id ? usStatus[c.id] : undefined;
          if (!st || st.missing.length) return [c];
          if (st.abandoned || st.expired) {
            cleared.push(`${c.id}: ${st.status} (USPTO)`);
            return [];
          }
          const term = st.termEnd ?? c.date;
          if (term < today) {
            cleared.push(`${c.id}: term ended ${formatDate(term)} (USPTO filing data)`);
            return [];
          }
          return [
            st.patentNumber
              ? { ...c, date: term, layer: "confirmed", statusUnknown: false, link: `US${st.patentNumber}`, note: `Granted US ${st.patentNumber} (USPTO: ${st.status}) — term from ${st.earliestParent ? `parent ${st.earliestParent}` : "its filing"} + 20 years${st.ptaDays ? ` + ${st.ptaDays} days PTA` : ""}; PTE and terminal disclaimers not included` }
              : { ...c, date: term, layer: "pending", statusUnknown: false, note: `Pending at the USPTO (${st.status}) — counted as if granted` },
          ];
        })
      : others;
    row("US", "US", "United States", molecule, dp, checked, usCombo ? molName : "Molecule patent", cleared);
  }

  // Canada — Health Canada Patent Register first, EPO family otherwise; data protection from the Register of Innovative Drugs
  if (want("CA") && (family?.length || hcPatents?.length || canada)) {
    const others: Cand[] = [];
    let molFact: Fact = unknown("Molecule patent not identified");
    const csp = (digits: string) => canada?.csp.find((c) => c.row.patent === digits && c.row.status === "Issued" && c.row.ends)?.row;
    const withCsp = (digits: string, end: string) => {
      const c = csp(digits);
      return c?.ends && c.ends > end ? { date: c.ends, tag: ` + CSP ${c.csp}` } : { date: end, tag: "" };
    };
    const seen = new Set<string>();
    // 0. A combination: the Canadian counterpart of the combination (or component) patent comes first.
    if (combo && mol?.ep) {
      const c = latest(
        (family?.find((f) => f.ep === mol.ep)?.canada ?? []).filter((a) => a.relation === "direct" && alive(a) && a.termEnd).map((a) => ({ date: a.termEnd!, a })),
      );
      if (c) {
        const digits = c.a.applicationNumber.replace(/\D/g, "");
        const e = withCsp(digits, c.date);
        molFact = fact(e.date, `EPO family: ${appLabel(c.a)}${e.tag} (${molName.toLowerCase()})`);
        seen.add(digits);
      }
    }
    // 1. Health Canada Patent Register (official listing for the products)
    // Canadian patents the EPO data shows as lapsed (INPADOC): a register listing does not prove them in force.
    const lapsedCa = new Map<string, string | null>();
    for (const f of family ?? [])
      for (const a of f.canada)
        if (!alive(a) && /lapsed|expired/i.test(a.status.code + a.status.label)) {
          const eff = /Effective DATE\s+(\d{4})(\d{2})(\d{2})/.exec(a.lastEvent?.text.join(" ") ?? "");
          lapsedCa.set(a.applicationNumber.replace(/\D/g, ""), eff ? `${eff[1]}-${eff[2]}-${eff[3]}` : a.status.date);
        }
    for (const p of hcPatents ?? []) {
      if (!p.expires) continue;
      seen.add(p.patent);
      const e = withCsp(p.patent, p.expires);
      if (lapsedCa.has(p.patent)) {
        const when = lapsedCa.get(p.patent);
        others.push({
          date: e.date,
          reason: `CA ${p.patent}${e.tag} · Patent Register`,
          layer: "unresolved",
          statusUnknown: true,
          id: `CA ${p.patent}${e.tag}`,
          what: `Health Canada Patent Register${p.category ? ` (${p.category.toLowerCase()})` : ""}`,
          note: `Listed by Health Canada, but the EPO data shows the patent lapsed${when ? ` on ${formatDate(when)}` : ""} (fee not paid) — counted as in force until checked with CIPO`,
        });
        continue;
      }
      if (p.category && MOLECULE_CATEGORY.test(p.category) && !(combo && molFact.source.startsWith("EPO family"))) {
        if (molFact.state !== "date" || sortKey(e.date) > sortKey(molFact.date!)) molFact = fact(e.date, `Patent Register: CA ${p.patent}${e.tag}`);
      } else others.push({ date: e.date, reason: `CA ${p.patent}${e.tag} · Patent Register${p.category ? ` (${p.category.toLowerCase()})` : ""}` });
    }
    // 2. EPO family: the molecule patent's counterpart when the register gives none; restrictive families' members
    for (const f of family ?? []) {
      for (const a of f.canada) {
        const digits = a.applicationNumber.replace(/\D/g, "");
        if (seen.has(digits) || !alive(a) || !a.termEnd) continue;
        if (f.ep === mol?.ep && a.relation === "direct" && molFact.state !== "date") {
          const e = withCsp(digits, a.termEnd);
          molFact = fact(e.date, `EPO family: ${appLabel(a)}${e.tag}`);
          seen.add(digits);
        }
      }
    }
    if (molFact.state === "unknown" && mol?.ep && family?.length) {
      const fam = family.find((f) => epKey(f.ep) === epKey(mol.ep!));
      molFact = (fam && counterpartFact(fam.canada.filter((a) => a.country === "CA"), molName)) ?? none("The molecule patent's family has no Canadian member (EPO data)");
    }
    if (family?.length) {
      for (const c of familyOthers(family, restrictiveEps, "CA", (f) => f.canada, today, mol?.ep ?? null, labels)) {
        const n = /CA\s*(\d+)/.exec(c.reason)?.[1];
        if (!n || !seen.has(n)) others.push(c);
      }
    }
    // The register states the end of data protection itself (paediatric extension included); NOC + 8 years only when it does not.
    const base = latest(
      (canada?.dataProtection ?? []).map((m) => ({
        date: m.row.ends && /^\d{4}-\d{2}-\d{2}$/.test(m.row.ends) ? m.row.ends : addMonths(m.row.noc, 96),
        drug: m.row.drug,
        official: !!(m.row.ends && /^\d{4}-\d{2}-\d{2}$/.test(m.row.ends)),
        noc: m.row.noc,
        pediatric: m.row.pediatric,
      })),
    );
    // A copy is still useful when canada.ca cannot be read, with its date beside the value (case 13).
    const fresh = canadaFreshness?.source === "snapshot" ? ` · PIT copy of ${canadaFreshness.asOf ? formatDate(canadaFreshness.asOf) : "an earlier date"} (live source unavailable)` : "";
    const dp = !canada
      ? unknown("Health Canada register not loaded")
      : base
        ? fact(
            base.date,
            base.official
              ? `Health Canada Register of Innovative Drugs: data protection ends (${base.drug}, NOC ${formatDate(base.noc)}${base.pediatric ? ", paediatric extension" : ""})${fresh}`
              : `Health Canada: ${base.drug} NOC ${formatDate(base.noc)} + 8 years${fresh}`,
          )
        : canadaFreshness?.source === "snapshot"
          ? unknown(`Not in PIT's copy of the Register of Innovative Drugs${fresh}`)
          : none("Not in the Register of Innovative Drugs");
    row("CA", "CA", "Canada", molFact, dp, others, molFact.source.startsWith("Patent Register") ? "Molecule patent" : molName);
  }

  // Gulf countries — EPO family members (national SA / AE, and GCC Patent Office GC patents, which
  // covered all GCC states until 2021), the UAE patent register, and the GCC patents PIT knows of. The EPO data covers these offices only in part: a family
  // with no member there is NOT taken as "no patent". Its patents are counted as possibly in force
  // until the end of the family's term (filing + 20 years), and the molecule patent's latest
  // possible end is shown.
  const gulf = (key: "SA" | "AE", name: string, codes: string[], dp: Fact) => {
    const fams = family ?? [];
    const pick = (f: DrugRegionPatents) => (f.saudi ?? []).filter((a) => codes.includes(a.country));
    const molFam = mol?.ep ? fams.find((f) => epKey(f.ep) === epKey(mol.ep!)) : undefined;
    const term = (f: DrugRegionPatents) => (f.epFiling ? addMonths(f.epFiling, 240) : null);
    // The UAE register was asked for the family's PCT applications (GCC patents are another register).
    const uaeNote = (f: DrugRegionPatents) => {
      const t = key === "AE" ? uaeCheckText(f.uae, formatDate) : null;
      return t ? ` · ${t}; GCC Patent Office not searched (no automated access)` : "";
    };
    let molecule: Fact;
    if (!mol?.ep) molecule = unknown("Molecule patent not identified");
    else if (molFam && pick(molFam).length)
      molecule = codes.map((c) => counterpartFact(pick(molFam).filter((a) => a.country === c), molName)).find(Boolean) ?? unknown("Not determined");
    else if (molFam && term(molFam))
      // No national record found: not a date. The family's term is a research estimate only.
      molecule = {
        state: "unknown",
        date: null,
        source: `${mol.ep}: no ${name} or GCC member in the EPO data (its coverage of these offices is incomplete) — no ${name} record found${uaeNote(molFam)}${key === "AE" && term(molFam)! < today ? ` · Any patent filed there from this family would have ended by ${formatDate(term(molFam)!)}` : ""}`,
        estimate: { date: term(molFam)!, basis: `If ${mol.ep}'s family had a ${name} / GCC patent, it would end at the latest ${formatDate(term(molFam)!)} (family filing + 20 years; no extension counted)` },
      };
    else molecule = unknown(family ? `${mol.ep}: no EPO family data` : `${name} / GCC data not loaded yet`);
    const others: Cand[] = codes.flatMap((c) => familyOthers(fams, restrictiveEps, c, pick, today, mol?.ep ?? null, labels));
    // Restrictive families with no member found here: an EP family is not a patent in this country.
    // Their terms are research estimates, not blockers.
    const estimates: NonNullable<EntryRow["estimates"]> = [];
    for (const f of fams) {
      if (!restrictiveEps.has(f.ep) || pick(f).length) continue;
      const end = term(f);
      if (!end || end < today) continue;
      estimates.push({
        what: `${f.ep} family (${labels.get(epKey(f.ep)) ?? "restrictive patent"})`,
        date: end,
        basis: `${key === "AE" && f.uae?.checked.length && !f.uae.checked.some((c) => c.found) ? "No record in the UAE patent register; a GCC patent cannot be excluded" : `No ${name} or GCC member found in the EPO data`}; if one exists it would end at the latest ${formatDate(end)} (family filing + 20 years)`,
      });
    }
    row(key, key, name, molecule, dp, others, molName, [], estimates);
  };
  // The Gulf rows are always shown: without family data they still carry the rules and the bounds.
  if (want("SA"))
    gulf(
      "SA",
      "Saudi Arabia",
      ["SA", "GC"],
      unknown("At least 5 years from approval in Saudi Arabia — approval date not in PIT's sources (Regulations for the Protection of Confidential Commercial Information, 2005, art. 5)"),
    );
  if (want("AE")) {
    const ede = aeProducts?.earliest ?? null;
    gulf("AE", "United Arab Emirates", ["AE", "GC"], {
      state: "unknown",
      date: null,
      source:
        `Requires manual review: Ministerial Decree 321/2020 (8 years from the UAE approval of an active ingredient not approved there before; products approved before about October 2020 are outside it; kept in force by Decree-Law 38/2024 art. 180(2) until its executive regulations) and Federal Law 11/2021 art. 62(2) (undisclosed test data, up to 5 years from submission) are different protections; Decree-Law 38/2024 art. 18 leaves the periods to regulations not yet issued. ` +
        (aeProducts === null || aeProducts === undefined
          ? "No official dataset imported yet: the first UAE authorisation is not known."
          : aeProducts.count
            ? `EDE directory: ${aeProducts.count} matching product(s); the earliest 'Registered On' found${ede ? ` (${ede.name}, ${formatDate(ede.date)})` : ""} is not assumed to be the originator's first UAE authorisation.`
            : "EDE directory: no matching product found."),
      ...(ede && ede.date >= "2020-10-01"
        ? { estimate: { date: addMonths(ede.date, 96), basis: `8 years (Decree 321/2020) from the earliest EDE 'Registered On' found — ${ede.name}, ${formatDate(ede.date)}; not verified as the originator's first UAE authorisation` } }
        : {}),
    });
  }

  const molFamily = mol?.ep ? (family ?? []).find((f) => epKey(f.ep) === epKey(mol.ep!)) : undefined;
  const noRecord = (name: string, extra = "") => ({
    state: "unknown" as const,
    date: null,
    source: `${mol?.ep ?? "The molecule patent"}: its family has no ${name}${extra} member in the EPO data — no record found (national register not searched)`,
  });

  // Central America — every country of the group is shown, with or without family members.
  if (want("CAM"))
    for (const [cc, name] of Object.entries(CENTRAL_AMERICA)) {
      const molecule: Fact = !mol?.ep
        ? unknown("Molecule patent not identified")
        : !family
          ? unknown("EPO family data not loaded")
          : ((molFamily && counterpartFact(molFamily.latin.filter((a) => a.country === cc), molName)) ?? noRecord(name));
      const others = familyOthers(family ?? [], restrictiveEps, cc, (f) => f.latin, today, mol?.ep ?? null, labels);
      const rule = LA_DATA_PROTECTION[cc];
      const listed = protectedEntity(cc, r.ingredients);
      const dp: Fact = listed
        ? listed
        : !rule
          ? unknown(`No verified data-protection rule for ${name} in PIT's sources`)
          : rule.years === null
            ? none(`${rule.rule} (${rule.basis})`)
            : unknown(`${rule.rule} — approval date not in PIT's sources (${rule.basis})`);
      row(`CAM-${cc}`, cc, name, molecule, dp, others);
    }

  // Eastern Europe — EU member states (EP via the EPC, SPC regulation, EU data protection) and
  // Ukraine, Moldova, Belarus and Russia (national and Eurasian patents, national rules).
  if (want("EEU")) {
    const filed = mol?.ep ? filings.get(epKey(mol.ep)) : undefined;
    const NON_EU_DP: Record<string, string> = {
      RU: "6 years from state registration in Russia, as reported (Federal Law 61-FZ art. 18(6); for generics split 4 + 2 years by Federal Law 429-FZ of 2014) — official text not read (WIPO Lex copy not accessible); Russian registration date not in PIT's sources",
      BY: "No verified rule: EAEU registration rules (EEC Council Decision No. 78 of 2016) and Belarusian law not read; Belarusian registration date not in PIT's sources",
      UA: "No verified rule: Law of Ukraine No. 2469-IX on medicinal products (main provisions applied later, as reported) and the earlier law not read; Ukrainian registration date not in PIT's sources",
      MD: "No verified rule found for Moldova; Moldovan registration date not in PIT's sources",
    };
    for (const [cc, name] of Object.entries(EASTERN_EUROPE)) {
      const eu = EU_EAST.includes(cc);
      const pick = (code: string) => (molFamily?.east ?? []).filter((a) => a.country === code);
      let molecule: Fact;
      if (!mol?.ep) molecule = unknown("Molecule patent not identified");
      else if (!family) molecule = unknown("EPO family data not loaded");
      else {
        const national = counterpartFact(pick(cc), molName);
        const eurasian = EAPC_TARGETS.includes(cc) ? counterpartFact(pick("EA"), molName) : null;
        const since = EPC_SINCE[cc];
        if (national) molecule = national;
        else if (eurasian) molecule = { ...eurasian, source: `${eurasian.source} · Eurasian patent, in effect in ${name}` };
        else if (since && filed && filed >= since) {
          // The EP designates the country: term, SPC in this country, lapse reported to the EPO.
          const st = molFamily?.national?.[cc];
          const term = addMonths(filed, 240);
          if (st?.state === "lapsed")
            molecule = { state: "ended", date: st.date, source: `${mol.ep} ${st.neverValidated ? "not validated" : "lapsed"} in ${name} · ${st.basis}` };
          else {
            const spcHere = countedSpcs((molFamily?.spc ?? []).filter((x) => x.country === cc));
            let end = term;
            let spcText = "";
            if (spcHere.countries.length && euShared?.first) {
              const e = spcEnd(filed, euShared.first.date);
              if (e > term) {
                end = e;
                spcText = ` · ${spcHere.text}${spcHere.pendingOnly ? " — assumed granted" : ""} · SPC end: ${euShared.first.name} ${formatDate(euShared.first.date)} + 15 years, at most term + 5 years`;
              }
            }
            molecule = {
              state: end < today ? "ended" : "date",
              date: end,
              source: `${mol.ep} · term: EP filing ${formatDate(filed)} + 20 years${spcText} · ${st?.state === "in-force" ? st.basis : `validation and annual fees in ${name} not reported to the EPO — counted as in force`}`,
            };
          }
        } else if (since && filed)
          molecule = {
            state: "unknown",
            date: null,
            source: `${mol.ep} was filed ${formatDate(filed)}, before ${name} joined the EPC (${formatDate(since)}): it covers ${name} only if it was extended there; no ${name} member in the EPO data — no record found`,
          };
        else molecule = noRecord(name, EAPC_TARGETS.includes(cc) ? " or Eurasian (EA)" : "");
      }
      const others = [
        ...familyOthers(family ?? [], restrictiveEps, cc, (f) => f.east ?? [], today, mol?.ep ?? null, labels),
        ...(EAPC_TARGETS.includes(cc) ? familyOthers(family ?? [], restrictiveEps, "EA", (f) => f.east ?? [], today, mol?.ep ?? null, labels) : []),
        // Library EP patents: only those filed after the country joined the EPC, with the status the
        // national office reported to the EPO; without a report the EP is not assumed valid there.
        ...(EPC_SINCE[cc]
          ? libraryOthers(r, "EU", mol, filings, { types, notGranted })
              .filter((c) => !filings.get(epKey(c.id ?? "")) || filings.get(epKey(c.id ?? ""))! >= EPC_SINCE[cc])
              .flatMap((c): Cand[] => {
                const st = (family ?? []).find((f) => epKey(f.ep) === epKey(c.id ?? ""))?.national?.[cc];
                if (st?.state === "lapsed") return [];
                if (st?.state === "in-force") return [{ ...c, note: `In force in ${name} — ${st.basis}` }];
                if (c.layer !== "confirmed") return [c];
                return [{ ...c, layer: "unresolved", statusUnknown: true, note: `EP designates ${name}; validation there not reported to the EPO — counted as possibly in force` }];
              })
          : []),
      ];
      if (eu && euShared) {
        const m = firstAuthBound(molecule);
        rows.push({
          key: `EEU-${cc}`,
          country: cc,
          label: name,
          molecule: m,
          dataProtection: euShared.dp,
          marketProtection: euShared.market,
          orphan: euShared.orphan,
          ...decide(m, euShared.dp, others, today, molName, euShared.marketFacts),
          cleared: [],
          estimates: m.estimate ? [{ what: molName, date: m.estimate.date, basis: m.estimate.basis }] : [],
        });
      } else row(`EEU-${cc}`, cc, name, molecule, unknown(NON_EU_DP[cc] ?? `No verified data-protection rule for ${name}`), others);
    }
  }

  // Latin America — EPO family, per country with any member of the drug's patent families
  if (want("LA") && family?.length) {
    const countries = new Map<string, string>();
    for (const f of family) for (const a of f.latin) countries.set(a.country, a.countryName);
    const molFam = mol?.ep ? family.find((f) => epKey(f.ep) === epKey(mol.ep!)) : undefined;
    for (const [cc, name] of [...countries.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const molecule: Fact = !mol?.ep
        ? unknown("Molecule patent not identified")
        : (molFam && counterpartFact(molFam.latin.filter((a) => a.country === cc), molName)) ?? none(`The molecule patent's family has no member in ${name} (EPO data)`);
      const others = familyOthers(family, restrictiveEps, cc, (f) => f.latin, today, mol?.ep ?? null, labels);
      const rule = LA_DATA_PROTECTION[cc];
      const listed = protectedEntity(cc, r.ingredients);
      const dp: Fact = listed
        ? listed
        : !rule
        ? unknown("No national source for data protection")
        : rule.years === null
          ? none(`${rule.rule} (${rule.basis})`)
          : unknown(`${rule.rule} — approval date not in PIT's sources (${rule.basis})`);
      row(`LA-${cc}`, cc, name, molecule, dp, others);
    }
  }

  return rows;
}
