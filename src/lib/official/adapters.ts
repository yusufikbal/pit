/**
 * Source adapters: what PIT knows about each official national source — where it is, how its
 * files are laid out, what its dates mean and how it may be read. One adapter per source; the
 * importer, store, matcher and screens are shared by all of them.
 */
import type { OfficialProduct } from "./model";

export type ProductField = Exclude<
  keyof OfficialProduct,
  "internal_id" | "country_code" | "source_id" | "active_ingredient_normalized" | "source_url" | "retrieved_at" | "verified_at" | "raw_record_hash" | "source_row" | "registration_date_type" | "source_last_updated"
>;

export interface SourceAdapter {
  id: string;
  country: string;
  countryName: string;
  authority: string;
  name: string;
  /** Page a person opens to download the official export. */
  sourceUrl: string;
  /** How PIT may read it: an automated fetch the operator allows, or an official export imported by a person. */
  access: { automated: false; reason: string } | { automated: true; schedule: string };
  /** Instructions shown next to the import form. */
  exportHowTo: string[];
  /** Column names (lower case, any language the source uses) per field. */
  columns: Partial<Record<ProductField, string[]>>;
  /** Order of day and month in numeric dates. */
  dateOrder: "dmy" | "mdy";
  /** What the registration date column means, in the source's words. */
  registrationDateType: string;
  /** Link to one record on the official site, when its id is known. */
  recordUrl?: (officialId: string) => string;
  /** Fewer records than this share of the current dataset: a full replacement needs confirmation. */
  dropGuard: number;
}

export const EDE_AE: SourceAdapter = {
  id: "ede",
  country: "AE",
  countryName: "United Arab Emirates",
  authority: "Emirates Drug Establishment (EDE)",
  name: "Registered Medical Product Directory",
  sourceUrl: "https://services.ede.gov.ae/drugdirectory?lang=en-US",
  access: {
    automated: false,
    reason:
      "The directory's robots.txt disallows automated access to /drugdirectory/ (checked 17.12.2026). The site offers an Excel / CSV export for users: download it there and import it here.",
  },
  exportHowTo: [
    "Open the EDE Registered Medical Product Directory.",
    "Leave the filters empty for the whole directory (or filter by active ingredient for a partial import).",
    "Click Excel (.xlsx) or CSV and save the file.",
    "Upload it below: PIT shows what is new, changed and removed before anything is saved.",
  ],
  columns: {
    official_product_id: ["id", "product id", "productid", "product code", "code"],
    registration_number: ["registration number", "registration no", "registration no.", "reg no", "reg. no", "registration #", "license number"],
    product_name: ["product name", "product", "trade name", "brand name", "name"],
    active_ingredient_raw: ["active ingredient", "active ingredients", "active ingredient(s)", "ingredient", "ingredients", "generic name", "scientific name", "active substance"],
    strength: ["strength", "strengths", "concentration"],
    dosage_form: ["pharmaceutical form", "form", "dosage form", "pharmaceutical dosage form"],
    route_of_administration: ["route", "route of administration", "routes of administration"],
    manufacturer: ["manufacturer", "manufacturer name", "manufacturing site"],
    marketing_authorisation_holder: ["marketing authorisation holder", "marketing authorization holder", "mah", "license holder", "licence holder", "applicant", "agent", "local agent"],
    country_of_origin: ["country of origin", "origin", "country"],
    registration_date: ["registered on", "registration date", "date of registration", "registered date"],
    registration_status: ["status", "registration status", "product status"],
    product_classification: ["classification", "product classification", "category", "product type"],
    originator_status: ["originator", "originator status", "innovator", "generic / originator", "product origin"],
    source_record_url: ["url", "link", "details", "details url"],
  },
  dateOrder: "dmy",
  registrationDateType: "EDE 'Registered On' of this product record (not assumed to be the first UAE authorisation of the substance)",
  recordUrl: (id) => `https://services.ede.gov.ae/drugdirectory/Products/Details/${encodeURIComponent(id)}?lang=en-US`,
  dropGuard: 0.8,
};

export const ADAPTERS: SourceAdapter[] = [EDE_AE];

export function adapterFor(country: string, source: string): SourceAdapter | null {
  return ADAPTERS.find((a) => a.country === country.toUpperCase() && a.id === source.toLowerCase()) ?? null;
}
