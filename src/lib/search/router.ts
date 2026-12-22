/**
 * PIT search: one box, three modules.
 *  - a patent / application number (EP, WO, PCT, US, CA, BR PI …) → PIT Patent Search
 *  - a question ("semaglutide tr ne zaman bitecek", "is there an SPC for apixaban in Europe?") → PIT Advisor
 *  - anything else (drug, active ingredient, brand) → PIT Drug Search
 * Turkish and English wording.
 */
import { looksLikePatentNumber } from "../patentNumber";

export type Target = "TR" | "EU" | "US" | "CA" | "LA" | "SA" | "AE" | "CAM" | "EEU";
export const TARGETS: Target[] = ["TR", "EU", "US", "CA", "LA", "SA", "AE", "CAM", "EEU"];
export const TARGET_LABEL: Record<Target, string> = {
  TR: "Türkiye",
  EU: "European Union",
  US: "United States",
  CA: "Canada",
  LA: "Latin America",
  SA: "Saudi Arabia",
  AE: "United Arab Emirates",
  CAM: "Central America",
  EEU: "Eastern Europe",
};

export type Intent = "expiry" | "molecule" | "spc" | "product" | "dataProtection" | "restrictive";
export const INTENT_LABEL: Record<Intent, string> = {
  expiry: "When does protection end?",
  molecule: "Molecule patent",
  spc: "SPC or extension",
  product: "Product on the market",
  dataProtection: "Data protection",
  restrictive: "Restrictive patents",
};

export type Route =
  | { module: "patent"; number: string }
  | { module: "drug"; query: string }
  | { module: "advisor"; question: string; drug: string; targets: Target[]; intents: Intent[] };

const fold = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i");

/** Country words → target (word boundaries; Turkish suffixes like "tr'de", "türkiye'de" included). */
const COUNTRY_WORDS: [RegExp, Target][] = [
  [/\b(tr|turkiye|turkey|turk)\w*/, "TR"],
  [/\b(orta amerika|central america|guatemala|belize|honduras|el salvador|nikaragua|nicaragua|kosta rika|costa rica|panama)\w*/, "CAM"],
  [/\b(dogu avrupa|eastern europe|east europe|polonya|poland|cekya|czech\w*|slovakya|slovakia|macaristan|hungary|romanya|romania|bulgaristan|bulgaria|hirvatistan|croatia|slovenya|slovenia|estonya|estonia|letonya|latvia|litvanya|lithuania|ukrayna|ukraine|moldova|belarus|rusya|russia)\w*/, "EEU"],
  [/\b(?<!dogu )(?<!eastern )(?<!east )(eu|ab|avrupa|europe|european)\w*/, "EU"],
  [/\b(?<!orta )(?<!central )(?<!latin )(us|usa|abd|amerika|america|united states|fda)\b\w*/, "US"],
  [/\b(ca|kanada|canada)\b\w*/, "CA"],
  [/\b(suudi|saudi|ksa|arabistan|arabia)\w*/, "SA"],
  [/\b(bae|uae|emirlik\w*|emirates|birlesik arap|dubai|abu dhabi)\b/, "AE"],
  [/\b(latin|latam|latin amerika|brezilya|brazil|meksika|mexico|arjantin|argentina|kolombiya|colombia|sili|chile|peru|ekvador|ecuador)\w*/, "LA"],
];

const INTENT_WORDS: [RegExp, Intent][] = [
  [/\b(spc|ek koruma|uzatma\w*|extension|csp|pte|patent term extension)\b/, "spc"],
  [/\b(veri koruma\w*|data protection|data exclusivity|market protection|pazar koruma\w*|orphan)\b/, "dataProtection"],
  [/\b(urun\w* var|urun\w*|product\w*|piyasa\w*|ruhsat\w*|marketed|authori[sz]\w*|on the market)\b/, "product"],
  [/\b(molekul\w*|molecule|compound|etken madde patent\w*)\b/, "molecule"],
  [/\b(kisitlayici|restrict\w*|blocking|engelleyen|formulasyon patent\w*|other patents|diger patent\w*|hangi patent\w*)\b/, "restrictive"],
  [/\b(ne zaman|bitecek|bitiyor|biter|bitis\w*|sona er\w*|expir\w*|when|until|jenerik|generic|giris\w*|entry|son tarih)\b/, "expiry"],
];

const QUESTION = /\?|\b(ne zaman|var mi|var mı|mi\b|mı\b|mu\b|mü\b|hangi|nedir|nasil|kac|when|what|which|is there|does|do|how|can)\b/;
const FILLER =
  /\b(ne zaman|var mi|mi|mu|hangi|nedir|nasil|kac|when|what|which|is there|is|are|does|do|how|can|the|in|for|of|a|an|icin|da|de|ta|te|ile|ve|and|patenti?|durumu|status|bitecek|bitiyor|biter|sona|erecek|expire[sd]?|expiry|until)\b/g;

/** Which module a query belongs to. */
export function routeQuery(raw: string, selected: Target[] = TARGETS): Route {
  const q = raw.trim();
  if (looksLikePatentNumber(q)) return { module: "patent", number: q };
  const f = fold(q);
  const intents = INTENT_WORDS.filter(([re]) => re.test(f)).map(([, i]) => i);
  const countries = COUNTRY_WORDS.filter(([re]) => re.test(f)).map(([, t]) => t);
  const isQuestion = QUESTION.test(f) || intents.length > 0;
  if (!isQuestion) return { module: "drug", query: q };
  // The drug: what is left after country, intent and question words.
  let rest = f;
  for (const [re] of [...COUNTRY_WORDS, ...INTENT_WORDS]) rest = rest.replace(new RegExp(re.source, "g"), " ");
  rest = rest.replace(FILLER, " ").replace(/[?.!,;:'’"]/g, " ").replace(/\s+/g, " ").trim();
  return {
    module: "advisor",
    question: q,
    drug: rest,
    targets: countries.length ? [...new Set(countries)] : selected,
    intents: intents.length ? [...new Set(intents)] : ["expiry"],
  };
}
