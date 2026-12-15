/**
 * What a patent protects, read from its first claim (EPO full text): the active substance itself,
 * a salt or crystal form, a formulation, a medical use, or a process. The molecule patent of a
 * medicine is the one whose first claim is the compound (for a biologic: the protein / antibody).
 *
 * English first; German and French wordings too (A publications in those languages).
 */

export type PatentType = "compound" | "salt-crystal" | "formulation" | "combination" | "use" | "process" | "other";

export interface PatentTypeInfo {
  /** EP number as asked (with or without kind code). */
  ep: string;
  type: PatentType | "unknown";
  /** The publication the claim was read from, e.g. "EP2317852B1". */
  publication: string | null;
  /** The start of claim 1, as published. */
  claim: string | null;
  /** Every category its independent claims cover (a patent can claim a compound and a formulation). */
  categories?: PatentType[];
  /** Which claims were read, e.g. "3 independent claims of EP2317852B1". */
  basis?: string;
  /** Why the type is unknown (claims not available …). */
  note?: string;
}

export const PATENT_TYPE_LABEL: Record<PatentTypeInfo["type"], string> = {
  compound: "Compound (molecule)",
  "salt-crystal": "Salt / crystal form",
  formulation: "Formulation",
  combination: "Combination",
  use: "Medical use",
  process: "Process",
  other: "Other",
  unknown: "Not read",
};

const clean = (s: string) =>
  s
    .replace(/\[\[IMG:\d+\]\]/g, " ")
    .replace(/^\s*(claim\s*)?1\s*[.):]\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();

const lead = (s: string) => s.toLowerCase().replace(/^(an?|the|one or more|ein(e|en)?|der|die|das|une?|les?|la)\s+/, "");

const USE = /^(use of|uses? of|verwendung|utilisation|application of)\b|^(method|methods|verfahren|méthode|procédé) (of|for|zur|de|pour) (treat|the treatment|prevent|the prevention|behandl|traitement|traiter)|\bfor use (in|as)\b|\bzur verwendung (bei|in|als)\b|\bpour (son )?utilisation\b|\bpour une utilisation\b/;
const PROCESS = /^(process|method|verfahren|procédé|méthode)\b.{0,40}\b(prepar|produc|manufactur|synthes|herstell|obtain|isolat|purif|fabrica|obtention)/;
const FORM_WORDS =
  "composition|compositions|formulation|formulations|dosage form|dosage unit|unit dosage|tablet|tablets|capsule|capsules|preparation|kit|solution|suspension|emulsion|patch|implant|injection|powder|granulate|granules|film|spray|cream|gel|ointment|medicament|zusammensetzung|formulierung|darreichungsform|tablette|kapsel|zubereitung|arzneimittel|composition pharmaceutique|forme posologique|comprimé|gélule";
const FORMULATION = new RegExp(
  `^((pharmaceutical|pharmazeutische|oral|orale|solid|feste|liquid|flüssige|topical|injectable|parenteral|stable|stabile|sterile|aqueous|wässrige|sustained[- ]release|extended[- ]release|modified[- ]release|controlled[- ]release|delayed[- ]release|immediate[- ]release|fixed[- ]dose|film[- ]coated|lyophili[sz]ed|ophthalmic|nasal|inhalable|transdermal|veterinary)\\s+)*(${FORM_WORDS})\\b`,
);
const CRYSTAL =
  /^(crystalline|crystal|polymorph\w*|amorphous|solid form|co-?crystal|hydrate|solvate|anhydrous|kristallin\w*|kristall\w*|polymorph\w*|amorph\w*|cristallin\w*|forme cristalline|sel)\b|\b(crystalline form|polymorphic form|crystal form|form [ivx]+\b|x-ray powder diffraction|xrpd|kristallform|forme cristalline)\b|^\S*\s*(salt|salts|salz|sel)\b/;
const COMPOUND =
  /^(compound|compounds|verbindung|verbindungen|composé|composés|isolated antibody|antibody|antibodies|monoclonal antibody|polypeptide|peptide|protein|fusion protein|nucleic acid|bispecific|antigen[- ]binding|antikörper|anticorps|oligonucleotide|sirna|antisense)\b|\b(of|der|de) (the )?(general )?(formula|formel)\b|\bor (a |an )?(pharmaceutically|physiologically|therapeutically) acceptable (salt|ester|prodrug|solvate)|\boder ein (pharmazeutisch|physiologisch) (annehmbares|verträgliches) salz|\bou un sel pharmaceutiquement acceptable/;

const PEPTIDE = /^[\w\-(),'’ ]{0,60}?\b(analog|analogue|analogs|analogues|derivative|derivatives|conjugate|conjugates|peptide|polypeptide|insulin|agonist)\b(?! (composition|formulation))/;

/** The type a first claim reads as (null when it says nothing clear). */
export function claimType(claim1: string, combination = false): PatentType {
  const text = clean(claim1);
  const l = lead(text);
  if (USE.test(l)) return "use";
  if (PROCESS.test(l)) return "process";
  if (FORMULATION.test(l)) {
    // A composition of two or more named actives (fixed-dose combination).
    if (combination && /\b(combination|kombination|association)\b/.test(l.slice(0, 300))) return "combination";
    return "formulation";
  }
  if (/^(combination|kombination|association)\b/.test(l)) return "combination";
  if (CRYSTAL.test(l.slice(0, 220))) return "salt-crystal";
  if (COMPOUND.test(l.slice(0, 400))) return "compound";
  // Peptides and biologics are claimed as analogues / derivatives: "A GLP-1 analog having … acylated …".
  if (PEPTIDE.test(l.slice(0, 160))) return "compound";
  return "other";
}

/** The start of the claim, for showing as the evidence. */
export function claimExcerpt(claim1: string, max = 180): string {
  const text = clean(claim1);
  return text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, "")} …` : text;
}
