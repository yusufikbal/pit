/**
 * Versioned regulatory rules: one entry per legal instrument and protection type. A calculation
 * uses a rule only when its legal basis, the product's eligibility and the starting date are all
 * verified; otherwise the result stays open and the rules are shown for review. Two rules for the
 * same protection are never reduced to the longer or the shorter one automatically.
 *
 * Only jurisdictions reviewed into this table are listed; the others still use the rule modules
 * they had (dataProtection.ts, registry.ts) until they are reviewed.
 */

export type ProtectionType =
  | "undisclosed-test-data"
  | "regulatory-data-exclusivity"
  | "market-exclusivity"
  | "generic-application"
  | "generic-authorisation"
  | "commercial-launch";

export type RuleVerification = "official-text-read" | "official-secondary" | "secondary-only" | "not-verified";

export interface RegulatoryRule {
  id: string;
  jurisdiction: string;
  legal_basis: string;
  protection_type: ProtectionType;
  /** ISO date or null when not verified. */
  effective_from: string | null;
  effective_until: string | null;
  eligible_product_type: string;
  triggering_event: string;
  /** In months; null when the instrument gives no fixed period. */
  duration_months: number | null;
  duration_text: string;
  application_window: string | null;
  exceptions: string | null;
  transitional_provisions: string | null;
  official_source_url: string | null;
  /** What PIT read, and where (quote or page). */
  evidence: string;
  verification_status: RuleVerification;
  last_reviewed_at: string;
}

export const RULES: RegulatoryRule[] = [
  {
    id: "AE-FL11-2021-art62",
    jurisdiction: "AE",
    legal_basis: "Federal Law No. 11 of 2021 on the Regulation and Protection of Industrial Property Rights, art. 62(1)–(2)",
    protection_type: "undisclosed-test-data",
    effective_from: null,
    effective_until: null,
    eligible_product_type:
      "Undisclosed information that results from considerable efforts, submitted to government authorities on their request for marketing pharmaceutical, agricultural or chemical products where new chemical compounds are used",
    triggering_event: "Date the information is provided to the authority",
    duration_months: null,
    duration_text: "Until confidentiality ends or up to 5 years, whichever is shorter",
    application_window: null,
    exceptions: "Disclosure by the competent authorities where necessary to protect the public (art. 62(3))",
    transitional_provisions: null,
    official_source_url: "https://www.wipo.int/wipolex/en/text/589520",
    evidence:
      "Art. 62(2): authorities must protect the information “from unlawful disclosure and commercial use, starting from the date when the information are provided to them until the cessation of confidentiality or for up to (5) five years, whichever is shorter”. Entry into force date not read.",
    verification_status: "official-text-read",
    last_reviewed_at: "2026-12-17",
  },
  {
    id: "AE-MD321-2020",
    jurisdiction: "AE",
    legal_basis: "Ministerial Decree No. 321 of 2020 (MOHAP) on the use of data and information of innovative pharmaceutical products",
    protection_type: "regulatory-data-exclusivity",
    effective_from: null,
    effective_until: null,
    eligible_product_type: "Innovative pharmaceutical product: contains an active ingredient that no other medical product had been approved with in the UAE (art. 1). A new form, strength or combination of an already approved active ingredient does not meet this definition",
    triggering_event: "Marketing approval of the innovative product in the UAE (art. 2)",
    duration_months: 96,
    duration_text: "8 years (art. 2): no reliance on the originator's data and no approval of a generic (art. 3)",
    application_window: "Last 2 years of the period, only for the full manufacture of a generic in the UAE (art. 3). Every generic applicant must show that the innovative product has no patent in force in the UAE (art. 4)",
    exceptions: "Public health in exceptional cases, or consent of the originator's marketing right holder (art. 5)",
    transitional_provisions: "Applies to products approved after its publication in the Official Gazette (about October 2020); products approved before stay under Ministerial Decree 404/2000 (art. 6). Kept in force by Decree-Law 38/2024 art. 180(2) until that law's executive regulations are issued",
    official_source_url: "https://www.dhcc.ae/gallery/%D9%82%D8%B1%D8%A7%D8%B1%20%D8%A7%D9%84%D9%88%D8%B2%D8%A7%D8%B1%D9%8A%20%D8%B1%D9%82%D9%85%20(321)%20%D9%84%D8%B3%D9%86%D8%A9%202020.pdf",
    evidence:
      "Arabic text read 29.12.2026 in the scan published by Dubai Healthcare City (dhcc.ae), machine-read; the exact publication date was not read. Still applied after 2 January 2025 under Decree-Law 38/2024 art. 180(2) as long as it does not contradict that law, until its executive regulations are issued (none found, 29.12.2026).",
    verification_status: "official-text-read",
    last_reviewed_at: "2026-12-29",
  },
  {
    id: "AE-DL38-2024-art18",
    jurisdiction: "AE",
    legal_basis: "Federal Decree-Law No. 38 of 2024 on medical products, the pharmacy profession and pharmaceutical establishments, art. 18 (protection of intellectual property), art. 180 (repeals), art. 181 (entry into force)",
    protection_type: "regulatory-data-exclusivity",
    effective_from: "2025-01-02",
    effective_until: null,
    eligible_product_type: "Documents and data of innovative medical products, developed in the UAE or imported (art. 18)",
    triggering_event: "Set by the executive regulations (not issued as far as PIT found)",
    duration_months: null,
    duration_text: "Periods and system of regulatory protection to be set by the executive regulations",
    application_window: null,
    exceptions: null,
    transitional_provisions:
      "Art. 180: Federal Law No. 8 of 2019 is repealed; regulations and decisions issued under it remain in force, where they do not contradict this Decree-Law, until its implementing regulations and decisions are issued. Art. 181: in force from 2 January 2025.",
    official_source_url: "https://faolex.fao.org/docs/pdf/uae240011.pdf",
    evidence:
      "Official Arabic text (FAOLEX copy, 78 pages) read 21.12.2026: art. 18 protects the documents and data of innovative medical products and leaves the periods and the system of regulatory protection to the executive regulations; art. 180(2) keeps decisions under Law 8/2019 in force until then.",
    verification_status: "official-text-read",
    last_reviewed_at: "2026-12-21",
  },
  // Eastern Europe (added 22.12.2026). The EU member states apply Directive 2001/83/EC art. 10
  // (8 + 2 (+1) years from the first EU authorisation), as PIT's Europe row does.
  {
    id: "RU-61FZ-art18",
    jurisdiction: "RU",
    legal_basis: "Federal Law No. 61-FZ of 12 April 2010 on the circulation of medicines, art. 18(6) (as amended by Federal Law 429-FZ of 2014)",
    protection_type: "regulatory-data-exclusivity",
    effective_from: null,
    effective_until: null,
    eligible_product_type: "Reference medicines registered in Russia (as reported)",
    triggering_event: "State registration of the reference medicine in Russia (as reported)",
    duration_months: 72,
    duration_text: "6 years; for generics 4 years before an application may rely on the data + 2 years before marketing; biosimilars 3 + 3 (as reported)",
    application_window: "After 4 years (generics) / 3 years (biosimilars), as reported",
    exceptions: null,
    transitional_provisions: null,
    official_source_url: "https://www.wipo.int/wipolex/en/legislation/details/22897",
    evidence:
      "WIPO Lex lists the consolidated text (RU438, amended up to Federal Law 494-FZ of 26.12.2024), but its PDF returned HTTP 403 to PIT (22.12.2026). Periods as reported by law-firm publications (National Law Review; Gorodissky).",
    verification_status: "secondary-only",
    last_reviewed_at: "2026-12-22",
  },
  {
    id: "UA-2469IX",
    jurisdiction: "UA",
    legal_basis: "Law of Ukraine No. 2469-IX of 28 July 2022 on medicinal products (consolidated 5 June 2025)",
    protection_type: "regulatory-data-exclusivity",
    effective_from: null,
    effective_until: null,
    eligible_product_type: "Not read",
    triggering_event: "Not read",
    duration_months: null,
    duration_text: "Not read: WIPO Lex notes provisions on the exclusivity of registration data; main provisions apply later than the law's entry into force (18.08.2022), as reported",
    application_window: null,
    exceptions: null,
    transitional_provisions: "Main provisions applied from a later date (reported as 1 January 2027 or 30 months after martial law ends — sources differ)",
    official_source_url: "https://www.wipo.int/wipolex/en/legislation/details/24011",
    evidence: "Official text not readable by PIT (WIPO Lex PDF access, 22.12.2026). No period is used.",
    verification_status: "not-verified",
    last_reviewed_at: "2026-12-22",
  },
  {
    id: "BY-EAEU",
    jurisdiction: "BY",
    legal_basis: "EAEU Rules of registration and examination of medicines (EEC Council Decision No. 78 of 3 November 2016) and Belarusian law",
    protection_type: "regulatory-data-exclusivity",
    effective_from: null,
    effective_until: null,
    eligible_product_type: "Not read",
    triggering_event: "Not read",
    duration_months: null,
    duration_text: "No period found in the sources read",
    application_window: null,
    exceptions: null,
    transitional_provisions: "EAEU transition period for national registrations ended in December 2025 (as reported)",
    official_source_url: null,
    evidence: "No official text read; no data-exclusivity period confirmed for Belarus or the EAEU rules.",
    verification_status: "not-verified",
    last_reviewed_at: "2026-12-22",
  },
  {
    id: "MD-national",
    jurisdiction: "MD",
    legal_basis: "Moldovan law on medicines",
    protection_type: "regulatory-data-exclusivity",
    effective_from: null,
    effective_until: null,
    eligible_product_type: "Not read",
    triggering_event: "Not read",
    duration_months: null,
    duration_text: "No rule found",
    application_window: null,
    exceptions: null,
    transitional_provisions: null,
    official_source_url: null,
    evidence: "No official or secondary source found (22.12.2026). Moldova is an EPC contracting state from 1 June 2026 (EPO).",
    verification_status: "not-verified",
    last_reviewed_at: "2026-12-22",
  },
  {
    id: "BZ-national",
    jurisdiction: "BZ",
    legal_basis: "Belizean law",
    protection_type: "regulatory-data-exclusivity",
    effective_from: null,
    effective_until: null,
    eligible_product_type: "Not read",
    triggering_event: "Not read",
    duration_months: null,
    duration_text: "No rule found (Belize is not a CAFTA-DR party)",
    application_window: null,
    exceptions: null,
    transitional_provisions: null,
    official_source_url: null,
    evidence: "No official or secondary source found (22.12.2026).",
    verification_status: "not-verified",
    last_reviewed_at: "2026-12-22",
  },
];

export const rulesFor = (jurisdiction: string, type?: ProtectionType) => RULES.filter((r) => r.jurisdiction === jurisdiction && (!type || r.protection_type === type));

/** A rule can drive an exact date only with an official text read, a fixed period and a verified trigger date. */
export function exactlyApplicable(rule: RegulatoryRule, triggerVerified: boolean): boolean {
  return rule.verification_status === "official-text-read" && rule.duration_months !== null && triggerVerified;
}
