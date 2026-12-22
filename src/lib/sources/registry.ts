/**
 * Source Registry: every data source PIT uses or has evaluated, per country and data type, with how
 * it is accessed and how far it is automated. The coverage dashboard, the Sources page and the
 * health checks read this list. A source is "active" only after a successful real check
 * (see health.ts) — written code alone does not make it active.
 */

export type DataType =
  | "patent-family"
  | "patent-status"
  | "patent-claims"
  | "spc"
  | "products"
  | "data-protection"
  | "linkage"
  | "rules";

/**
 * auto       read live by PIT on each search (cached)
 * scheduled  read automatically on a schedule into a stored copy
 * copy       official file read by PIT's update script, committed with its date
 * rule       written law applied to an official date
 * import     official file the user downloads and uploads (Import Center)
 * none       no permitted automated access found
 */
export type Automation = "auto" | "scheduled" | "copy" | "rule" | "import" | "none";

export interface SourceDef {
  id: string;
  /** ISO country code, "EU", "INT" (international) or "LA" (several Latin American countries). */
  country: string;
  authority: string;
  name: string;
  url: string;
  dataTypes: DataType[];
  access: "rest-api" | "bulk-file" | "open-data-api" | "html" | "pdf" | "upload" | "law-text" | "none";
  auth: "none" | "oauth-client-credentials" | "api-key" | "session";
  automation: Automation;
  /** Module(s) implementing it. */
  implementation: string | null;
  /** Env variables it needs (names only). */
  env?: string[];
  limitations: string;
  alternatives?: string;
  /** Real request used by the health check (GET), with what a valid answer contains. */
  check?: { url: string; expect: RegExp | "pdf" | "bytes>100000" };
}

export const SOURCES: SourceDef[] = [
  // ── International ──────────────────────────────────────────────────────────
  {
    id: "epo-ops",
    country: "INT",
    authority: "European Patent Office",
    name: "Open Patent Services (Register, INPADOC families and legal events, full-text claims)",
    url: "https://www.epo.org/en/searching-for-patents/data/web-services/ops",
    dataTypes: ["patent-family", "patent-status", "patent-claims", "spc"],
    access: "rest-api",
    auth: "oauth-client-credentials",
    automation: "auto",
    implementation: "src/lib/epo/*, src/lib/services/*",
    env: ["EPO_CONSUMER_KEY", "EPO_CONSUMER_SECRET"],
    limitations: "Weekly quota (fair use). National coverage varies by office: TR, SA, AE and GCC documents are largely missing; national legal events depend on what each office reports.",
    alternatives: "WIPO PATENTSCOPE (no free API for legal status); national registers.",
  },
  {
    id: "wipo-pct",
    country: "INT",
    authority: "WIPO",
    name: "PCT contracting states, national phase time limits, reservations; WIPO Lex (laws, Paris Convention)",
    url: "https://www.wipo.int/en/web/pct-system/pct-contracting-states",
    dataTypes: ["rules"],
    access: "html",
    auth: "none",
    automation: "copy",
    implementation: "src/lib/jurisdictions/registry.ts",
    limitations: "Read by hand into the jurisdiction registry (versioned); not re-read automatically.",
    check: { url: "https://www.wipo.int/en/web/pct-system/pct-contracting-states", expect: /Saudi Arabia/ },
  },
  // ── Türkiye ────────────────────────────────────────────────────────────────
  {
    id: "tr-titck-products",
    country: "TR",
    authority: "TİTCK",
    name: "Ruhsatlı Beşeri Tıbbi Ürünler Listesi (weekly Excel)",
    url: "https://www.titck.gov.tr/dinamikmodul/85",
    dataTypes: ["products"],
    access: "bulk-file",
    auth: "none",
    automation: "scheduled",
    implementation: "src/lib/turkey/*",
    limitations: "No originator / generic flag; licence date per presentation.",
    alternatives: "TİTCK reference product lists, SGK reimbursement list (EK-4/A).",
    check: { url: "https://www.titck.gov.tr/dinamikmodul/85", expect: /Ruhsatl[^"]*\.xlsx/ },
  },
  {
    id: "tr-epo-national",
    country: "TR",
    authority: "TÜRKPATENT via EPO",
    name: "Annual fees (PGFP) and lapses (PG25) reported to the EPO",
    url: "https://www.epo.org/en/searching-for-patents/data/web-services/ops",
    dataTypes: ["patent-status"],
    access: "rest-api",
    auth: "oauth-client-credentials",
    automation: "auto",
    implementation: "src/lib/epo/nationalStatus.ts",
    limitations: "Only what TÜRKPATENT reports; no report ≠ not validated.",
  },
  {
    id: "tr-turkpatent",
    country: "TR",
    authority: "TÜRKPATENT",
    name: "Patent research / EPATS",
    url: "https://www.turkpatent.gov.tr/",
    dataTypes: ["patent-status"],
    access: "none",
    auth: "session",
    automation: "none",
    implementation: null,
    limitations: "Search behind e-Devlet / interactive portal; no public API or bulk data found.",
    alternatives: "EPO INPADOC national events (used); Resmi Patent Bülteni (PDF).",
  },
  // ── European Union ─────────────────────────────────────────────────────────
  {
    id: "eu-ema-medicines",
    country: "EU",
    authority: "EMA",
    name: "Medicines output report (centrally authorised medicines, Excel)",
    url: "https://www.ema.europa.eu/en/documents/report/medicines-output-medicines-report_en.xlsx",
    dataTypes: ["products", "data-protection"],
    access: "bulk-file",
    auth: "none",
    automation: "auto",
    implementation: "src/lib/ema/medicines.ts",
    limitations: "Central procedure only; national / MRP / DCP authorisations are not in it.",
    alternatives: "HMA MRI Product Index (uploaded exports), national agency databases.",
    check: { url: "https://www.ema.europa.eu/en/documents/report/medicines-output-medicines-report_en.xlsx", expect: "bytes>100000" },
  },
  {
    id: "eu-ema-epar",
    country: "EU",
    authority: "EMA",
    name: "EPAR overview pages — legal type (hybrid / generic / biosimilar) and reference medicine",
    url: "https://www.ema.europa.eu/en/medicines/human/EPAR/camcevi",
    dataTypes: ["data-protection"],
    access: "html",
    auth: "none",
    automation: "auto",
    implementation: "src/lib/ema/epar*.ts",
    limitations: "Read for up to 4 reference candidates per drug, cached 30 days. A page that cannot be read (e.g. HTTP 429) leaves the medicine as a reference candidate.",
    check: { url: "https://www.ema.europa.eu/en/medicines/human/EPAR/camcevi", expect: /hybrid medicine/ },
  },
  {
    id: "eu-mri",
    country: "EU",
    authority: "HMA / CMDh",
    name: "MRI Product Index exports (MRP / DCP)",
    url: "https://mri-production.cts-mrp.eu/product-search",
    dataTypes: ["products", "data-protection"],
    access: "upload",
    auth: "session",
    automation: "import",
    implementation: "src/lib/mri/*",
    limitations: "The search API needs an anti-bot token; exports are uploaded by the user.",
  },
  {
    id: "eu-national-spc",
    country: "EU",
    authority: "National patent offices (DPMA, INPI, UIBM, OEPM …)",
    name: "National SPC registers",
    url: "https://www.dpma.de/",
    dataTypes: ["spc"],
    access: "none",
    auth: "none",
    automation: "none",
    implementation: null,
    limitations: "Not connected; SPCs come from INPADOC events (expiry often missing).",
  },
  // ── United States ──────────────────────────────────────────────────────────
  {
    id: "us-orange-book",
    country: "US",
    authority: "FDA",
    name: "Orange Book (openFDA)",
    url: "https://open.fda.gov/apis/drug/orangebook/",
    dataTypes: ["products", "patent-status", "data-protection", "linkage"],
    access: "rest-api",
    auth: "none",
    automation: "auto",
    implementation: "src/lib/us/*",
    limitations: "Listed patents and exclusivities only; unlisted patents not included.",
    check: { url: 'https://api.fda.gov/drug/orangebook.json?search=products.active_ingredients.name:"SEMAGLUTIDE"&limit=1', expect: /"results"/ },
  },
  {
    id: "us-drugsfda",
    country: "US",
    authority: "FDA",
    name: "Drugs@FDA (openFDA) — biologics (BLA)",
    url: "https://open.fda.gov/apis/drug/drugsfda/",
    dataTypes: ["products"],
    access: "rest-api",
    auth: "none",
    automation: "auto",
    implementation: "src/lib/us/drugsFda*.ts",
    limitations: "Reference / biosimilar relationship weak (reference_drug flag not reliable for BLAs); the Purple Book is preferred when it lists the product.",
    check: { url: 'https://api.fda.gov/drug/drugsfda.json?search=products.active_ingredients.name:"ADALIMUMAB"+AND+application_number:BLA*&limit=1', expect: /BLA/ },
  },
  {
    id: "us-purple-book",
    country: "US",
    authority: "FDA",
    name: "Purple Book — monthly data file (licensed biologics, exclusivity dates)",
    url: "https://purplebooksearch.fda.gov/downloads",
    dataTypes: ["products", "data-protection"],
    access: "bulk-file",
    auth: "none",
    automation: "scheduled",
    implementation: "src/lib/us/purpleBook*.ts",
    limitations:
      "Monthly. FDA publishes reference product exclusivity dates only where it has determined them (empty for many older biologics: then PIT computes first licensure + 12 years). Orphan exclusivity is indication-specific and is shown, not used for the entry date.",
    check: { url: "https://purplebooksearch.fda.gov/downloads", expect: /purplebook-search-[A-Za-z]+-data-download\.csv/ },
  },
  {
    id: "us-uspto-odp",
    country: "US",
    authority: "USPTO",
    name: "Open Data Portal (patent file wrapper, PTA, continuity)",
    url: "https://data.uspto.gov/",
    dataTypes: ["patent-status", "patent-family"],
    access: "rest-api",
    auth: "api-key",
    automation: "auto",
    implementation: "src/lib/us/uspto*.ts, /api/us-status",
    env: ["USPTO_API_KEY"],
    limitations: "Active only when USPTO_API_KEY is set (pending from the owner). Routes and key header verified 16.12.2026; response field names verified at the first call with a key.",
  },
  // ── Canada ─────────────────────────────────────────────────────────────────
  {
    id: "ca-dpd",
    country: "CA",
    authority: "Health Canada",
    name: "Drug Product Database REST API",
    url: "https://health-products.canada.ca/api/documentation/dpd-documentation-en.html",
    dataTypes: ["products"],
    access: "rest-api",
    auth: "none",
    automation: "auto",
    implementation: "src/lib/canada/dpd*.ts",
    limitations: "Status date is the date of the current status, not always the first approval.",
    check: { url: "https://health-products.canada.ca/api/drug/activeingredient/?lang=en&type=json&ingredientname=semaglutide", expect: /drug_code/ },
  },
  {
    id: "ca-registers",
    country: "CA",
    authority: "Health Canada",
    name: "Register of Innovative Drugs, CSP register, Patent Register",
    url: "https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/register-innovative-drugs.html",
    dataTypes: ["data-protection", "spc", "linkage"],
    access: "html",
    auth: "none",
    automation: "auto",
    implementation: "src/lib/canada/*",
    limitations: "canada.ca is sometimes unreachable from Vercel: a dated copy shipped with PIT is used then.",
    check: { url: "https://pr-rdb.hc-sc.gc.ca/", expect: "bytes>100000" },
  },
  {
    id: "ca-cipo",
    country: "CA",
    authority: "CIPO",
    name: "Canadian Patents Database",
    url: "https://www.ic.gc.ca/opic-cipo/cpd/eng/search/number.html",
    dataTypes: ["patent-status"],
    access: "none",
    auth: "none",
    automation: "none",
    implementation: null,
    limitations: "Not connected (interactive search). Patent status comes from INPADOC events.",
    alternatives: "CIPO open data (bulk patent data) — to evaluate.",
  },
  // ── Latin America ──────────────────────────────────────────────────────────
  {
    id: "br-anvisa",
    country: "BR",
    authority: "ANVISA",
    name: "Dados abertos — medicamentos registrados (CSV)",
    url: "https://dados.anvisa.gov.br/dados/DADOS_ABERTOS_MEDICAMENTOS.csv",
    dataTypes: ["products"],
    access: "bulk-file",
    auth: "none",
    automation: "scheduled",
    implementation: "src/lib/brazil/*",
    limitations: "No dosage form in the file (taken from the CMED price list, br-cmed).",
    check: { url: "https://dados.anvisa.gov.br/dados/", expect: /DADOS_ABERTOS_MEDICAMENTOS/ },
  },
  {
    id: "br-cmed",
    country: "BR",
    authority: "ANVISA / CMED",
    name: "Lista de preços de medicamentos (CMED, CSV) — presentations and product type",
    url: "https://dados.anvisa.gov.br/dados/TA_PRECO_MEDICAMENTO.csv",
    dataTypes: ["products"],
    access: "bulk-file",
    auth: "none",
    automation: "scheduled",
    implementation: "src/lib/brazil/cmed*.ts",
    limitations: "Only medicines with a regulated price are listed; registrations not in the list keep an unknown dosage form.",
    check: { url: "https://dados.anvisa.gov.br/dados/", expect: /TA_PRECO_MEDICAMENTO\.csv/ },
  },
  {
    id: "co-invima-cum",
    country: "CO",
    authority: "INVIMA",
    name: "Código Único de Medicamentos (datos.gov.co, Socrata API)",
    url: "https://www.datos.gov.co/d/i7cb-raxc",
    dataTypes: ["products"],
    access: "open-data-api",
    auth: "none",
    automation: "auto",
    implementation: "src/lib/colombia/*",
    limitations: "Active ingredient is free text (cleaned by PIT).",
    check: { url: "https://www.datos.gov.co/resource/i7cb-raxc.json?$limit=1", expect: /expediente/ },
  },
  {
    id: "co-invima-protected",
    country: "CO",
    authority: "INVIMA",
    name: "Entidades químicas con información no divulgada protegida (Decreto 2085/2002), monthly PDF",
    url: "https://www.invima.gov.co/productos-vigilados/medicamentos-y-productos-biologicos/autorizacion-de-comercializacion-registros",
    dataTypes: ["data-protection"],
    access: "pdf",
    auth: "none",
    automation: "scheduled",
    implementation: "scripts/update-protected-lists.py, .github/workflows/official-lists.yml",
    limitations: "PDF layout; a few wrapped rows may be lost.",
    check: {
      url: "https://www.invima.gov.co/productos-vigilados/medicamentos-y-productos-biologicos/autorizacion-de-comercializacion-registros",
      expect: /acom-for110-mp|ass-rsa-179/,
    },
  },
  {
    id: "sv-srs-protected",
    country: "SV",
    authority: "SRS El Salvador",
    name: "Productos farmacéuticos con protección de datos de prueba (PDF)",
    url: "https://www.srs.gob.sv/",
    dataTypes: ["data-protection"],
    access: "pdf",
    auth: "none",
    automation: "copy",
    implementation: "scripts/update-protected-lists.py",
    limitations: "Copy of March 2026; new editions must be located by hand (no stable list page found).",
    check: { url: "https://www.srs.gob.sv/wp-content/uploads/2026/03/Listado-de-moleculas-con-proteccion-de-datos-Marzo-2026.pdf", expect: "pdf" },
  },
  {
    id: "mx-patmed",
    country: "MX",
    authority: "IMPI",
    name: "PATMED (patents for allopathic medicines, linkage)",
    url: "https://patmed.impi.gob.mx/",
    dataTypes: ["linkage", "patent-status"],
    access: "upload",
    auth: "none",
    automation: "import",
    implementation: null,
    limitations:
      "Not automated: the PATMED application detects automated clients (webdriver / headless / bot checks) and throttles requests — the operator does not accept bots. The semi-annual list is also published in IMPI's Gaceta (SIGA), which is behind reCAPTCHA. Excel export by hand → Import Center.",
  },
  {
    id: "mx-cofepris",
    country: "MX",
    authority: "COFEPRIS",
    name: "Registros sanitarios (search viewer)",
    url: "https://www.gob.mx/cofepris",
    dataTypes: ["products"],
    access: "none",
    auth: "none",
    automation: "none",
    implementation: null,
    limitations: "Search viewer only; no bulk data found.",
  },
  {
    id: "pe-digemid",
    country: "PE",
    authority: "DIGEMID",
    name: "Datos de prueba — new chemical entities with protection (PDF)",
    url: "https://www.digemid.minsa.gob.pe/",
    dataTypes: ["data-protection", "products"],
    access: "pdf",
    auth: "none",
    automation: "none",
    implementation: null,
    limitations:
      "Cloudflare blocks automated requests to the whole minsa.gob.pe domain, including the DIGEMID document repository (api-repositorio-digemid.minsa.gob.pe), checked 17.12.2026. No copy on Peru's open data portal found.",
    check: { url: "https://www.digemid.minsa.gob.pe/Archivos/DatosDePrueba/DATOS_PRUEBA-01-26.pdf", expect: "pdf" },
  },
  // ── Gulf ───────────────────────────────────────────────────────────────────
  {
    id: "sa-sfda-open-data",
    country: "SA",
    authority: "SFDA",
    name: "Open data — registered human medicines, local and imported (Excel)",
    url: "https://www.sfda.gov.sa/ar/open-data",
    dataTypes: ["products"],
    access: "bulk-file",
    auth: "none",
    automation: "scheduled",
    implementation: "src/lib/saudi/*",
    limitations: "Edition 2023; no approval dates; dosage form only when the trade name states it.",
    alternatives: "SFDA Drugs List page (filter form has CAPTCHA fields: not automated).",
    check: { url: "https://www.sfda.gov.sa/ar/open-data?page=2", expect: /الأدوية-البشرية|%D8%A7%D9%84%D8%A8%D8%B4%D8%B1%D9%8A%D8%A9/ },
  },
  {
    id: "ae-ede-directory",
    country: "AE",
    authority: "Emirates Drug Establishment (EDE)",
    name: "Registered Medical Product Directory (17,200 records on 17.12.2026) — official Excel / CSV export",
    url: "https://services.ede.gov.ae/drugdirectory?lang=en-US",
    dataTypes: ["products"],
    access: "upload",
    auth: "none",
    automation: "import",
    implementation: "src/lib/official/* (adapter EDE_AE), /admin/sources",
    limitations:
      "robots.txt disallows automated access to /drugdirectory/: no crawling or automated export. The user downloads the site's Excel / CSV export and imports it in Data sources (preview, history, drop guard). 'Registered On' is the record's registration date — never assumed to be the originator's first UAE authorisation.",
  },
  {
    id: "ae-ede",
    country: "AE",
    authority: "Emirates Drug Establishment / MOHAP",
    name: "Registered medicines price list",
    url: "https://mohap.gov.ae/en/services/request-for-a-price-list-of-registered-medications",
    dataTypes: ["products"],
    access: "none",
    auth: "none",
    automation: "none",
    implementation: null,
    limitations:
      "Paid request (500 AED); registered products otherwise only through MOHAP's API marketplace (subscription). mohap.gov.ae did not answer automated requests (17.12.2026). Abu Dhabi DoH lists: TLS chain of doh.gov.ae cannot be verified; Dubai DHA drug code list: no open download.",
  },
  {
    id: "ae-ip-law",
    country: "AE",
    authority: "UAE (federal law, via WIPO Lex)",
    name: "Federal Law No. 11 of 2021 on industrial property — art. 62 undisclosed test data",
    url: "https://www.wipo.int/wipolex/en/text/589520",
    dataTypes: ["data-protection"],
    access: "law-text",
    auth: "none",
    automation: "rule",
    implementation: "src/lib/library/entry.ts (UAE row)",
    limitations:
      "Art. 62(2): test data protected up to 5 years from submission. Ministerial Decree 321 of 2020 (8 years from UAE approval) could not be read: uaelegislation.gov.ae blocks automated access (Cloudflare).",
    check: { url: "https://www.wipo.int/wipolex/en/text/589520", expect: /Undisclosed Information/ },
  },
];

export const COUNTRY_NAME: Record<string, string> = {
  INT: "International",
  TR: "Türkiye",
  EU: "European Union",
  US: "United States",
  CA: "Canada",
  BR: "Brazil",
  CO: "Colombia",
  MX: "Mexico",
  PE: "Peru",
  SV: "El Salvador",
  SA: "Saudi Arabia",
  AE: "United Arab Emirates",
  CAM: "Central America",
  EEU: "Eastern Europe",
};
