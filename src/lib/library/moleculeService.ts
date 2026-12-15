import "server-only";
import { patentsForIngredients } from "../canada/patentRegister";
import { loadPatentRegister } from "../canada/patentRegisterStore";
import { getFamilyWithLegal } from "../services/familyService";
import { getUsOrangeBook } from "../us/fetch";
import { moleculeInfo, type PatentTypes } from "./entry";
import type { LibraryRecord } from "./model";
import { pickMolecule, type EpCandidate, type MoleculeFind } from "./moleculeFinder";
import { PATENT_TYPE_LABEL } from "./patentType";
import { getPatentType } from "./patentTypeService";
import { readRaw, writeRaw } from "./store";

const STORE = "pit-library/molecule-patents-v2.json";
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
  try {
    const us = await getUsOrangeBook(r.ingredients);
    for (const p of us.patents.filter((x) => x.substance).slice(0, 4)) sources.push({ epodoc: `US${p.number}`, via: `Orange Book substance patent US ${p.number}` });
  } catch {
    /* Orange Book not reachable: other sources still help */
  }
  try {
    const reg = await loadPatentRegister();
    for (const p of patentsForIngredients(r.ingredients, reg).filter((x) => x.category && /medicinal\s+ingredient/i.test(x.category)).slice(0, 3))
      sources.push({ epodoc: `CA${p.patent}`, via: `Health Canada medicinal-ingredient patent CA ${p.patent}` });
  } catch {
    /* register not loaded */
  }

  const candidates: EpCandidate[] = [];
  for (const s of sources) {
    try {
      for (const m of await epMembers(s.epodoc)) if (!candidates.some((c) => c.ep === m.ep)) candidates.push({ ...m, via: s.via });
    } catch {
      /* family not found for this number */
    }
  }
  // The molecule patent claims the compound: a candidate whose first claim is a formulation, salt,
  // use or process is passed over for the next one that fits the dates.
  const passed = new Set<string>();
  let find = pickMolecule(r, candidates);
  while (find.ep && passed.size < 4) {
    const t = await getPatentType(find.ep);
    if (t.type === "compound" || t.type === "unknown") break;
    passed.add(find.ep);
    const note = `${find.ep} claims a ${PATENT_TYPE_LABEL[t.type].toLowerCase()}, not the compound`;
    find = pickMolecule(r, candidates.filter((c) => !passed.has(c.ep)));
    if (!find.ep) find = { ...find, check: note };
  }
  if (sources.length) await save(key, find);
  return find;
}
