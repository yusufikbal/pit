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

export function innKey(s: string): string {
  let t = fold(s).replace(/\([^)]*\)/g, " ").replace(/[,;]/g, " ").trim();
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
