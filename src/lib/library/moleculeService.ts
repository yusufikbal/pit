import "server-only";
import { patentsForIngredients } from "../canada/patentRegister";
import { loadPatentRegister } from "../canada/patentRegisterStore";
import { getFamilyWithLegal } from "../services/familyService";
import { getUsOrangeBook } from "../us/fetch";
import { moleculeInfo, type PatentTypes } from "./entry";
import type { LibraryRecord } from "./model";
import { pickMolecule, type EpCandidate, type MoleculeFind } from "./moleculeFinder";
import { getPatentTypes } from "./patentTypeService";
import { forRouteGroup, recordRouteGroup } from "./productForm";
import { readRaw, writeRaw } from "./store";

const STORE = "pit-library/molecule-patents-v3.json";
type Saved = Record<string, MoleculeFind & { at: string }>;
let cache: Saved | null = null;

async function loadSaved(): Promise<Saved> {
  if (cache) return cache;
  const raw = await readRaw(STORE).catch(() => null);
  cache = raw ? (JSON.parse(raw) as Saved) : {};
  return cache;
}

async function save(key: string, find: MoleculeFind) {
  const saved = await loadSaved();
  saved[key] = { ...find, at: new Date().toISOString() };
  await writeRaw(STORE, JSON.stringify(saved)).catch((e) => console.warn("[PIT] molecule store", (e as Error).message));
}

/** EP members of a publication's family, with the EP filing date. */
async function epMembers(epodoc: string): Promise<{ ep: string; filingDate: string | null }[]> {
  const fam = await getFamilyWithLegal({ epodoc });
  const out = new Map<string, string | null>();
  for (const m of fam.members) {
    if (m.publication.country !== "EP" || !m.publication.docNumber) continue;
    const ep = `EP${m.publication.docNumber}`;
    if (!out.get(ep)) out.set(ep, m.application?.date ?? null);
  }
  return [...out.entries()].map(([ep, filingDate]) => ({ ep, filingDate }));
}

/**
 * The molecule patent of a library record: the library's own (by subject or date), else found
 * through the Orange Book substance patents and Health Canada's medicinal-ingredient patents.
 */
export async function findMoleculePatent(r: LibraryRecord, refresh = false, types?: PatentTypes): Promise<MoleculeFind> {
  const info = moleculeInfo(r, types);
  const own = info.patent;
  if (own?.ep)
    return info.source === "library"
      ? { ep: own.ep, via: "Patent library", confidence: "library", check: "named in the library", termEnd: null, candidates: [] }
      : {
          ep: own.ep,
          via: info.source === "date" ? "Patent library notes (matched to the molecule date by PIT)" : "Patent library notes (claim 1 is the compound)",
          confidence: "high",
          check: info.source === "date" ? "ends on the library's molecule date; claim 1 checked" : "claim 1 is the compound",
          termEnd: null,
          candidates: [],
        };
  const key = `${r.title}|${r.tr.molecule.raw}|${r.eu.molecule.raw}`;
  if (!refresh) {
    const hit = (await loadSaved())[key];
    if (hit) return hit;
  }

  const sources: { epodoc: string; via: string }[] = [];
  const incomplete: string[] = [];
  try {
    // Only products of the record's dosage form (case 14): a tablet's patents say nothing about the injection.
    const us = forRouteGroup(await getUsOrangeBook(r.ingredients), recordRouteGroup(r));
    const substance = us.patents.filter((x) => x.substance).sort((a, b) => (a.expires ?? "9").localeCompare(b.expires ?? "9"));
    for (const p of substance.slice(0, 6)) sources.push({ epodoc: `US${p.number}`, via: `Orange Book substance patent US ${p.number}` });
  } catch (e) {
    incomplete.push(`FDA Orange Book: not reachable (${(e as Error).message})`);
  }
  try {
    const reg = await loadPatentRegister();
    for (const p of patentsForIngredients(r.ingredients, reg).filter((x) => x.category && /medicinal\s+ingredient/i.test(x.category)).slice(0, 3))
      sources.push({ epodoc: `CA${p.patent}`, via: `Health Canada medicinal-ingredient patent CA ${p.patent}` });
  } catch {
    /* register not loaded: Orange Book still helps */
  }

  const candidates: EpCandidate[] = [];
  for (const s of sources) {
    let members: { ep: string; filingDate: string | null }[] | null = null;
    for (let attempt = 0; attempt < 2 && !members; attempt++) {
      try {
        members = await epMembers(s.epodoc);
      } catch (e) {
        if (attempt === 1) incomplete.push(`${s.via}: family not retrieved (${(e as Error).message})`);
      }
    }
    for (const m of members ?? []) if (!candidates.some((c) => c.ep === m.ep)) candidates.push({ ...m, via: s.via });
  }

  // Evidence: the claims. Only a patent whose independent claims cover the compound can be the
  // molecule patent; date and year fits rank such patents, they never establish identity (case 1).
  const claimTypes = await getPatentTypes(candidates.slice(0, 16).map((c) => c.ep));
  const typeOf = new Map<string, string>(claimTypes.map((t) => [t.ep, t.type]));
  const compounds = candidates.filter((c) => typeOf.get(c.ep) === "compound");
  const unread = candidates.filter((c) => (typeOf.get(c.ep) ?? "unknown") === "unknown");
  const ranked = pickMolecule(r, compounds, 0);
  const withTypes = (list: MoleculeFind["candidates"]) => list.map((c) => ({ ...c, type: typeOf.get(c.ep) ?? "unknown" }));
  const all = withTypes(pickMolecule(r, candidates, 0).candidates);
  let find: MoleculeFind;
  if (ranked.ep) {
    const best = ranked.candidates[0];
    const equal = ranked.candidates.filter((c) => c.score === best.score);
    // Several compound patents with the same term (a parent and its divisionals): one molecule date,
    // the parent (earliest number) is shown and the others are named. Different terms need review.
    const sameTerm = equal.filter((c) => c.termEnd === best.termEnd);
    const tied = equal.length > sameTerm.length;
    const parent = [...sameTerm].sort((a, b) => a.ep.localeCompare(b.ep))[0];
    const siblings = sameTerm.filter((c) => c !== parent).map((c) => c.ep);
    const confirmed = parent.score >= 2 && !tied;
    find = {
      ...ranked,
      ep: parent.ep,
      via: parent.via,
      termEnd: parent.termEnd,
      confidence: confirmed ? "high" : "medium",
      verification: confirmed ? "VERIFIED" : tied ? "MANUAL_REVIEW_REQUIRED" : "SUPPORTED_CANDIDATE",
      check: `claims the compound${parent.check !== "dates do not match" ? ` · ${parent.check}` : " · the library's dates do not confirm it"}${
        siblings.length ? ` · same term also claimed by ${siblings.join(", ")} (divisional / same filing)` : ""
      }${tied ? ` · ${equal.length} compound patents with different terms fit equally: review` : ""}`,
      candidates: all,
      incomplete,
    };
  } else {
    find = {
      ep: null,
      via: null,
      confidence: "none",
      verification: incomplete.length || unread.length ? "UNVERIFIED" : "MANUAL_REVIEW_REQUIRED",
      check: !candidates.length
        ? "No candidate found"
        : `No candidate claims the compound (${candidates.length} read${unread.length ? `, ${unread.length} without full-text claims` : ""})`,
      termEnd: null,
      candidates: all,
      incomplete,
    };
  }
  if (incomplete.length) {
    // Not kept: the next look-up tries the failed sources again.
    return find;
  }
  if (sources.length) await save(key, find);
  return find;
}
