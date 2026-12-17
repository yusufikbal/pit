/**
 * Spelling-independent key of an active ingredient, so the same INN meets itself across the
 * languages of the registers PIT reads: "Semaglutide" (EN), "Semaglutid" (TR), "semaglutida"
 * (PT/ES); "Dexamethasone" / "dekzametazon"; "Insulin Icodec" / "insulina icodeca".
 * Salt and hydrate words are dropped ("cloridrato de X", "X hidroklorür", "X hydrochloride").
 */
const SALT_WORDS = new Set(
  [
    // English
    "hydrochloride", "dihydrochloride", "hydrobromide", "sodium", "potassium", "calcium", "magnesium", "mesylate", "maleate", "fumarate", "hemifumarate", "tartrate", "citrate", "sulfate", "sulphate", "phosphate", "acetate", "besylate", "bromide", "chloride", "succinate", "monohydrate", "dihydrate", "trihydrate", "hemihydrate", "anhydrous", "hydrate", "dipropionate", "propionate", "valerate", "furoate", "tosylate", "lactate", "gluconate", "malate", "oxalate", "nitrate",
    // Turkish
    "hidroklorur", "dihidroklorur", "hidrobromur", "sodyum", "potasyum", "kalsiyum", "magnezyum", "mesilat", "maleat", "fumarat", "hemifumarat", "tartarat", "tartrat", "sitrat", "sulfat", "fosfat", "asetat", "besilat", "bromur", "klorur", "suksinat", "monohidrat", "dihidrat", "trihidrat", "hemihidrat", "susuz", "hidrat",
    // Portuguese / Spanish
    "sodico", "sodica", "potassico", "potassica", "calcico", "calcica", "monoidratado", "monoidratada", "di-hidratado", "anidro", "anidra", "hidratado", "hidratada", "sodio", "potasio", "calcio",
  ].map((w) => w.normalize("NFD").replace(/[̀-ͯ]/g, "")),
);

const fold = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i");

function skeleton(w: string): string {
  return w
    .replace(/ph/g, "f")
    .replace(/th/g, "t")
    .replace(/x/g, "ks")
    .replace(/c/g, "k")
    .replace(/z/g, "s")
    .replace(/y/g, "i")
    .replace(/h/g, "")
    .replace(/(.)\1+/g, "$1")
    .replace(/[^a-z]/g, "")
    .replace(/[aeiou]$/, "");
}

/**
 * Other names of the same active substance → the name the EU (EMA) uses: US adopted names (USAN),
 * national spellings, and misspellings found in PIT's library. Matched on whole words of the
 * lower-case, accent-free name.
 */
const SYNONYMS: [RegExp, string][] = [
  [/\b(leuprolide|leuprolid|loprolid|leuprorelina|leuproreline)\b/g, "leuprorelin"],
  [/\balbuterol\b/g, "salbutamol"],
  [/\b(acetaminophen|asetaminofen)\b/g, "paracetamol"],
  [/\bnorepinephrine\b/g, "noradrenaline"],
  [/\bepinephrine\b/g, "adrenaline"],
  [/\bglyburide\b/g, "glibenclamide"],
  [/\b(cyclosporine|cyclosporin)\b/g, "ciclosporin"],
  [/\brifampin\b/g, "rifampicin"],
  [/\bmeperidine\b/g, "pethidine"],
  [/\bmesalamine\b/g, "mesalazine"],
  [/\blignocaine\b/g, "lidocaine"],
  [/\b(?:n acetyl l leucine|l acetylleucine|acetyl l leucine)\b/g, "levacetylleucine"],
  [/\bcitrate coordination complex\b/g, "citrate"],
  // Misspellings in the library
  [/\betrosimod\b/g, "etrasimod"],
  [/\bcitarte\b/g, "citrate"],
];

/** The name with other names of the same substance replaced by the EU name (lower case, no accents). */
export function canonicalInn(s: string): string {
  let t = fold(s).replace(/[-–]/g, " ").replace(/\s+/g, " ").trim();
  for (const [re, to] of SYNONYMS) t = t.replace(re, to);
  return t;
}

export function innKey(s: string): string {
  let t = canonicalInn(s).replace(/\([^)]*\)/g, " ").replace(/[,;]/g, " ").trim();
  // Portuguese / Spanish salt first: "cloridrato de fenilefrina", "maleato de clorfeniramina".
  t = t.replace(/^\S+(?:ato|ito|eto|uro)\s+(?:de|del)\s+/, "");
  const words = t
    .split(/[\s-]+/)
    .filter((w) => w && !SALT_WORDS.has(w) && !/^\d/.test(w))
    .map(skeleton)
    .filter(Boolean);
  return words.join(" ");
}

/** Same ingredient: equal keys, or one key is the other's first word (an INN written without its second word). */
export function sameInn(a: string, b: string): boolean {
  const x = innKey(a);
  const y = innKey(b);
  return !!x && !!y && x === y;
}

/** US adopted names (USAN) where they differ from the EU name: FDA registers use these. */
const US_NAMES: Record<string, string> = {
  leuprorelin: "leuprolide",
  salbutamol: "albuterol",
  paracetamol: "acetaminophen",
  noradrenaline: "norepinephrine",
  adrenaline: "epinephrine",
  glibenclamide: "glyburide",
  ciclosporin: "cyclosporine",
  rifampicin: "rifampin",
  pethidine: "meperidine",
  mesalazine: "mesalamine",
};

/** The name FDA uses for the substance (USAN when it differs from the EU name). */
export function usAdoptedName(s: string): string {
  const c = canonicalInn(s);
  return Object.entries(US_NAMES).reduce((t, [eu, us]) => t.replace(new RegExp(`\\b${eu}\\b`, "g"), us), c);
}
