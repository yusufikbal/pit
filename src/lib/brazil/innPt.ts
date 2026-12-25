/**
 * Key of an active ingredient for ANVISA's Portuguese names (DCB), on top of PIT's general `innKey`:
 *  "brometo de tiotrópio monoidratado" = "tiotropium bromide"; "ácido zoledrônico" = "zoledronic acid";
 *  "risanquizumabe" = "risankizumab"; "besilato de anlodipino" = "amlodipine besylate".
 * Salts, esters' carriers and hydrates are dropped, word order does not matter.
 */
import { canonicalInn } from "../inn";

/** Substances whose Portuguese name is a different word (accent-free, lower case) → the EU name. */
const NAMES: [RegExp, string][] = [
  [/\bcloreto\b/g, "chloride"],
  [/\bbrometo\b/g, "bromide"],
  [/\biodeto\b/g, "iodide"],
  [/\bfluoreto\b/g, "fluoride"],
  [/\bethinyl o?estradiol\b|\betinil estradiol\b/g, "ethinylestradiol"],
  [/\bbicarbonato\b/g, "bicarbonate"],
  [/\barsenio\b/g, "arsenic"],
  [/\bmicofenolato de mofetila?\b|\bmycophenolate mofetil\b/g, "mycophenolatemofetil"],
  [/\bisavuconazoni(?:o|um)\b/g, "isavuconazole"],
  [/\bvitamina? d ?3\b/g, "colecalciferol"],
  [/\bcholecalciferol\b/g, "colecalciferol"],
  [/\btoxina botulinica(?: tipo)?(?: a)?\b|\bbotulinum toxin(?: type)?(?: a)?\b|\b(?:ona|abo|inco|dari|pra|letibotulinum)?botulinumtoxina?\b/g, "botulinumtoxin"],
  [/\bciclossilicato de zirconio(?: e)?(?: de)?(?: sodico| sodio)?\b|\bsodium zirconium cyclosilicate\b/g, "zirconium cyclosilicate"],
  [/\b(?:sacarato de )?(?:hidroxido|oxido) (?:de ferro|ferrico)(?: iii)? sacarosado\b|\bsacarato de (?:hidroxido|oxido) (?:ferrico|de ferro)(?: iii)?\b|\biron sucrose\b|\bferric hydroxide sucrose complex\b/g, "ironsucrose"],
  [/\b(?:carboximaltose|carboximaltosidio) (?:ferrica|de ferro)\b|\bferric carboxymaltose\b/g, "ironcarboxymaltose"],
  [/\bderisomaltose ferrica\b|\bferric derisomaltose\b/g, "ironderisomaltose"],
  [/\bacido? valproico\b|\bvalproato(?: de sodio| semissodico)?\b|\bdivalproato de sodio\b|\bvalproate(?: sodium| semisodium)?\b|\bdivalproex\b/g, "valproicum"],
  [/\bsomatropina\b/g, "somatropin"],
  [/\bacetilcisteina\b/g, "acetylcysteine"],
  [/\bfilgrastima\b/g, "filgrastim"],
  [/\bpegfilgrastima\b/g, "pegfilgrastim"],
  [/\bciclosporina\b/g, "ciclosporin"],
  [/\bundecilato\b|\bundecanoato\b/g, "undecanoate"],
  [/\bglicopirrolato\b|\bglycopyrrolate\b/g, "glycopyrronium"],
  [/\bcomplexo\b|\bcomplex\b/g, " "],
];

/** Salts, solvates and presentation words, in both languages (after folding). */
const DROP = new Set(
  (
    "hydrochloride dihydrochloride hydrobromide sodium potassium calcium magnesium mesylate dimesylate maleate fumarate hemifumarate tartrate bitartrate hemitartrate citrate sulfate sulphate bisulfate hydrogensulfate phosphate acetate besylate bromide chloride succinate hemisuccinate monohydrate dihydrate trihydrate tetrahydrate hemihydrate sesquihydrate pentahydrate heptahydrate anhydrous hydrate hydrated dipropionate propionate valerate furoate tosylate lactate gluconate malate oxalate nitrate palmitate xinafoate trifenatate carbonate undecanoate arginine erbumine tert butylamine olamine diolamine tromethamine trometamol medoxomil etexilate disoproxil alafenamide disodium dipotassium hemicalcium iodide pamoate embonate decanoate enantate enanthate cypionate caproate hexanoate stearate dimaleate esylate edisylate napsylate saccharate camsylate propanediol dimethyl sulfoxide acid dibasic monobasic usp " +
    "sodico sodica dissodico dissodica monossodico monossodica potassico potassica dipotassico calcico calcica hemicalcica magnesico magnesica monoidratado monoidratada monohidratado monohidratada diidratado diidratada triidratado triidratada tetraidratado tetraidratada pentaidratado heptaidratado hemiidratado hemiidratada sesquiidratado hidratado hidratada idratado idratada anidro anidra mono di tri tetra penta hepta hemi sesqui bis semi sodio potassio potasio calcio magnesio arginina erbumina olamina trometamina alafenamida propanodiol dimetilsulfoxido acido dibasico dibasica monobasico monobasica " +
    "liposomal lipossomal lipossomais peguilado peguilada pegylated micronizado micronizada micronised recombinante recombinant humano humana human purificado purificada de do da del e and com with"
  ).split(" "),
);
/** Any hydrate: "hemieptaidratado", "sesquihydrate". */
const HYDRATE = /(?:h?idratad[oa]s?|hydrated?)$/;
/** "cloridrato de X", "fumarato de X": the salt named first. */
const SALT_PREFIX = /^(?:\S*?(?:ato|ito|eto|uro)|bromide|iodide|chloride|fluoride)\s+(?:de|del|do|da)\s+/;
/** Simple anions: "sodium acetate" and "potassium acetate" are different substances, so the metal stays. */
const ANION = /^(?:acet|citr|carbon|bicarbon|phosph|fosf|sulf|sulph|glucon|glicon|lact|nitr|glicerofosf|glycerophosph)at[oe]$|^(?:chlorid|bromid|iodid|fluorid|hidroxid|hydroxid|oxid)[oe]$/;

const plain = (s: string) => canonicalInn(s).replace(/[’'`´]/g, "").replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

function skeleton(w: string): string {
  return w
    .replace(/ph/g, "f")
    .replace(/th/g, "t")
    .replace(/qu(?=[ei])/g, "k")
    .replace(/x/g, "ks")
    .replace(/c/g, "k")
    .replace(/z/g, "s")
    .replace(/y/g, "i")
    .replace(/w/g, "v")
    .replace(/h/g, "")
    .replace(/(.)\1+/g, "$1")
    .replace(/(?:ium|io)$/, "i")
    // Portuguese spelling: "everolimo", "sinvastatina", "espironolactona", "alfaoctocogue", "alglicosidase"
    .replace(/limus$/, "limo")
    .replace(/m(?=[^aeiou])/g, "n")
    .replace(/^es(?=[^aeious])/, "s")
    .replace(/gue$/, "g")
    .replace(/gluk/g, "glik")
    .replace(/desoksi/g, "deoksi")
    .replace(/[aeiou]+$/, "");
}

/** The active part named only by its salt: "alendronato de sódio", "alendronate sodium" = "alendronic acid". */
const acidStem = (w: string) => w.replace(/at[oe]$/, "ic");

export function brInnKey(name: string): string {
  let t = plain(name);
  for (const [re, to] of NAMES) t = t.replace(re, to);
  t = t.replace(/\s+/g, " ").trim();
  // "alfaepoetina" = "epoetin alfa": the Greek letter is a word of its own in both spellings.
  const words = t.split(" ").flatMap((w) => {
    const g = /^(alfa|alpha|beta|gama|gamma|delta)([a-z]{4,})$/.exec(w);
    return g ? [g[1], g[2].replace(/^(.)\1/, "$1")] : [w];
  }).map((w) => (w === "alpha" ? "alfa" : w === "gamma" ? "gama" : w)).filter((w) => w && !/^\d/.test(w));
  const drop = (w: string) => DROP.has(w) || HYDRATE.test(w);
  const rest = words.join(" ").replace(SALT_PREFIX, "").replace(SALT_PREFIX, "").split(" ").filter((w) => w && !drop(w));
  const all = words.filter((w) => !/^(de|da|do|del|e|and)$/.test(w) && !HYDRATE.test(w));
  // Nothing but a salt: the salt itself ("sodium chloride"), or its acid ("alendronato de sódio").
  const active = rest.length ? rest : words.filter((w) => !drop(w));
  const kept = active.some((w) => !ANION.test(w)) ? active : all;
  return kept.map(acidStem).map(skeleton).filter(Boolean).sort().join(" ");
}

/** The separate substances of one ANVISA entry; "sacubitril valsartana sódica hidratada" names two. */
export function brKeys(inns: string[]): string[] {
  const parts = inns.flatMap((i) => (/sacubitril.*valsartan/i.test(i) ? ["sacubitril", "valsartan"] : i.split(/\s*[+;/]\s*/)));
  return [...new Set(parts.map(brInnKey).filter(Boolean))].sort();
}

/** Same set of active ingredients (salt and hydrate forms of one substance count once). */
export function sameIngredients(want: string[], have: string[]): boolean {
  const a = brKeys(want);
  const b = brKeys(have);
  return a.length > 0 && a.length === b.length && a.every((x, i) => x === b[i]);
}
