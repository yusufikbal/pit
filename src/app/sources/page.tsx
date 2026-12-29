import type { Metadata } from "next";
import { SiteFooter } from "@/components/DataNotices";
import { Logo } from "@/components/Logo";
import { HC_CSP_URL, HC_RICD_URL } from "@/lib/canada/register";
import { HC_PATENT_REGISTER_PAGE } from "@/lib/canada/patentRegister";
import { EMA_MEDICINES_URL } from "@/lib/ema/medicines";
import { ANVISA_MEDICINES_CSV } from "@/lib/brazil/fetch";
import { TITCK_LIST_PAGE } from "@/lib/turkey/fetch";
import { REGISTRY_VERSION, SOURCES as REGISTRY_SOURCES } from "@/lib/jurisdictions/registry";

export const metadata: Metadata = { title: "Sources — PIT", robots: { index: false, follow: false } };

/** One source in a cell: automatic (PIT reads it), rule (written law PIT applies) or none (not available). */
type S = { name: string; href?: string; kind: "auto" | "copy" | "rule" | "none"; note?: string };

const OPS = "https://www.epo.org/en/searching-for-patents/data/web-services/ops";
const EPO_FAMILY: S = { name: "EPO INPADOC family and legal events", href: OPS, kind: "auto", note: "each search" };

const COUNTRIES: { country: string; patents: S[]; products: S[]; protection: S[]; extension: S[] }[] = [
  {
    country: "Türkiye",
    patents: [
      { name: "Drug library", kind: "auto", note: "uploaded" },
      EPO_FAMILY,
      { name: "TÜRKPATENT annual fees and lapses reported to the EPO", href: OPS, kind: "auto", note: "each search" },
      { name: "TÜRKPATENT register", href: "https://www.turkpatent.gov.tr/", kind: "none" },
    ],
    products: [{ name: "TİTCK licensed products list", href: TITCK_LIST_PAGE, kind: "auto", note: "weekly" }],
    protection: [{ name: "6 years from the first Customs Union authorisation", kind: "rule", note: "Ruhsatlandırma Yönetmeliği" }],
    extension: [{ name: "No SPC system in Türkiye", kind: "rule" }],
  },
  {
    country: "European Union",
    patents: [
      { name: "European Patent Register (OPS)", href: OPS, kind: "auto", note: "each search" },
      EPO_FAMILY,
    ],
    products: [{ name: "EMA medicines data", href: EMA_MEDICINES_URL, kind: "auto", note: "every 12 hours" }],
    protection: [{ name: "8 years data · 10 years market · orphan 10 years", kind: "rule", note: "from the first EU authorisation" }],
    extension: [
      { name: "SPC grants in INPADOC events", href: OPS, kind: "auto" },
      { name: "National SPC registers", kind: "none" },
    ],
  },
  {
    country: "United States",
    patents: [
      { name: "FDA Orange Book (openFDA)", href: "https://open.fda.gov/apis/drug/orangebook/", kind: "auto", note: "every 12 hours" },
      EPO_FAMILY,
      { name: "USPTO Open Data Portal", href: "https://data.uspto.gov/", kind: "none", note: "needs an API key" },
    ],
    products: [
      { name: "FDA Orange Book", href: "https://open.fda.gov/apis/drug/orangebook/", kind: "auto" },
      { name: "Drugs@FDA (biologics, BLA)", href: "https://open.fda.gov/apis/drug/drugsfda/", kind: "auto", note: "every 12 hours" },
      { name: "FDA Purple Book (biologics, biosimilars, interchangeables)", href: "https://purplebooksearch.fda.gov/downloads", kind: "auto", note: "monthly file, checked weekly" },
    ],
    protection: [
      { name: "Orange Book exclusivities (NCE …)", kind: "auto" },
      { name: "Purple Book: reference product exclusivity (FDA dates)", href: "https://purplebooksearch.fda.gov/downloads", kind: "auto", note: "where FDA publishes a date" },
      { name: "Biologics: 12 years from first licensure", kind: "rule", note: "BPCIA, when FDA publishes no date" },
    ],
    extension: [{ name: "PTE included in Orange Book dates", kind: "rule" }],
  },
  {
    country: "Canada",
    patents: [
      { name: "Health Canada Patent Register", href: HC_PATENT_REGISTER_PAGE, kind: "auto" },
      EPO_FAMILY,
      { name: "CIPO register", href: "https://www.ic.gc.ca/opic-cipo/cpd/eng/search/number.html", kind: "none" },
    ],
    products: [{ name: "Drug Product Database (DPD) API", href: "https://health-products.canada.ca/api/documentation/dpd-documentation-en.html", kind: "auto", note: "daily" }],
    protection: [{ name: "Register of Innovative Drugs", href: HC_RICD_URL, kind: "auto", note: "every 12 hours" }],
    extension: [{ name: "CSP register", href: HC_CSP_URL, kind: "auto", note: "every 12 hours" }],
  },
  {
    country: "Brazil",
    patents: [EPO_FAMILY, { name: "INPI gazette (RPI): status, divisionals, nullity, court cases", href: "https://revistas.inpi.gov.br/rpi/", kind: "auto", note: "weekly" }],
    products: [
      { name: "ANVISA open data (registered medicines)", href: ANVISA_MEDICINES_CSV, kind: "auto", note: "weekly" },
      { name: "CMED price list (dosage form, product type)", href: "https://dados.anvisa.gov.br/dados/TA_PRECO_MEDICAMENTO.csv", kind: "auto", note: "weekly" },
      { name: "ANVISA registrations (reference product, form code)", href: "https://dados.anvisa.gov.br/dados/CONSULTAS/PRODUTOS/", kind: "auto", note: "weekly" },
    ],
    protection: [{ name: "None for human medicines", kind: "rule", note: "Law 10.603/2002" }],
    extension: [{ name: "No term extension", kind: "rule" }],
  },
  {
    country: "Colombia",
    patents: [EPO_FAMILY, { name: "SIC register", kind: "none" }],
    products: [{ name: "INVIMA Código Único de Medicamentos (datos.gov.co)", href: "https://www.datos.gov.co/d/i7cb-raxc", kind: "auto", note: "daily" }],
    protection: [
      { name: "INVIMA list of protected chemical entities", href: "https://www.invima.gov.co/productos-vigilados/medicamentos-y-productos-biologicos/autorizacion-de-comercializacion-registros", kind: "copy", note: "monthly list, PIT copy of 30.09.2026" },
      { name: "5 years from approval", kind: "rule", note: "Decree 2085/2002" },
    ],
    extension: [{ name: "Not available", kind: "none" }],
  },
  {
    country: "Mexico",
    patents: [
      EPO_FAMILY,
      { name: "IMPI PATMED (drug patents, linkage)", href: "https://patmed.impi.gob.mx/", kind: "none", note: "blocks automated clients; Gaceta (SIGA) behind reCAPTCHA" },
    ],
    products: [{ name: "COFEPRIS (search viewer only, no download)", kind: "none" }],
    protection: [{ name: "5 years from approval", kind: "rule", note: "USMCA art. 20.48" }],
    extension: [{ name: "Supplementary certificate for grant delays", kind: "none" }],
  },
  {
    country: "Argentina · Chile · Peru",
    patents: [EPO_FAMILY, { name: "National registers (INPI AR, INAPI, INDECOPI)", kind: "none" }],
    products: [{ name: "ANMAT, ISP, DIGEMID (no open download; DIGEMID blocks automated access)", kind: "none" }],
    protection: [
      { name: "Argentina: none", kind: "rule", note: "Law 24.766" },
      { name: "Chile, Peru: 5 years from approval", kind: "rule", note: "Law 19.039 · D.Leg. 1072" },
    ],
    extension: [{ name: "Not available", kind: "none" }],
  },
  {
    country: "Other Latin America",
    patents: [EPO_FAMILY],
    products: [{ name: "No open national register found", kind: "none" }],
    protection: [
      { name: "El Salvador: SRS list of products with data protection", href: "https://www.srs.gob.sv/", kind: "copy", note: "PIT copy of 03.2026" },
      { name: "CAFTA-DR / TPA countries: 5 years", kind: "rule", note: "others: no source" },
    ],
    extension: [{ name: "Not available", kind: "none" }],
  },
  {
    country: "Saudi Arabia",
    patents: [EPO_FAMILY, { name: "EPO coverage of SA / GCC patents is incomplete: missing members counted as possibly in force", kind: "rule" }, { name: "SAIP register", kind: "none" }],
    products: [{ name: "SFDA registered drugs list (no automated download)", href: "https://www.sfda.gov.sa/en/drugs-list", kind: "none" }],
    protection: [{ name: "At least 5 years from approval", kind: "rule", note: "2005 Regulations, art. 5" }],
    extension: [{ name: "Term extension for approval delay", kind: "none", note: "Patent Law regulations" }],
  },
  {
    country: "United Arab Emirates",
    patents: [EPO_FAMILY, { name: "UAE patent register (Ministry of Economy), by PCT number", kind: "auto" }, { name: "No AE / GCC record: no record found (family terms only as research estimates)", kind: "rule" }, { name: "GCC Patent Office register (a few known patents only)", kind: "none" }],
    products: [{ name: "EDE Registered Medical Product Directory (official export, imported in Data sources)", href: "https://services.ede.gov.ae/drugdirectory?lang=en-US", kind: "copy", note: "robots.txt disallows automated access" }],
    protection: [{ name: "Law 11/2021 art. 62(2), Decree 321/2020, Decree-Law 38/2024 — requires manual review", kind: "rule", note: "see Data sources" }],
    extension: [{ name: "Not available", kind: "none" }],
  },
  {
    country: "Central America (GT · BZ · HN · SV · NI · CR · PA)",
    patents: [EPO_FAMILY, { name: "National patent registers", kind: "none" }],
    products: [{ name: "National medicines registers", kind: "none" }],
    protection: [
      { name: "CAFTA-DR states: 5 years from approval (GT, HN, SV, NI, CR); Panama: TPA, 5 years", kind: "rule", note: "approval dates not in PIT's sources" },
      { name: "El Salvador: SRS list of protected molecules", href: "https://www.srs.gob.sv/", kind: "auto", note: "weekly probe" },
      { name: "Belize: no rule found", kind: "none" },
    ],
    extension: [{ name: "Not available", kind: "none" }],
  },
  {
    country: "Eastern Europe — EU states (PL · CZ · SK · HU · RO · BG · HR · SI · EE · LV · LT)",
    patents: [
      EPO_FAMILY,
      { name: "EP designates the state only if filed after its EPC accession (EPO list)", kind: "rule" },
      { name: "Validation, annual fees and lapses reported to the EPO (INPADOC)", kind: "auto" },
      { name: "National patent registers", kind: "none" },
    ],
    products: [{ name: "EMA central authorisations (valid in all EU states)", kind: "auto" }, { name: "National-only authorisations", kind: "none" }],
    protection: [{ name: "EU rule: 8 + 2 (+1) years from the first EU authorisation", kind: "rule", note: "as the Europe row" }],
    extension: [{ name: "SPC events per country (INPADOC; applications counted as granted)", kind: "auto" }, { name: "National SPC registers", kind: "none" }],
  },
  {
    country: "Eastern Europe — Ukraine · Moldova · Belarus · Russia",
    patents: [EPO_FAMILY, { name: "Eurasian patents (EA) for Russia and Belarus", kind: "auto" }, { name: "National patent registers", kind: "none" }],
    products: [{ name: "National medicines registers", kind: "none" }],
    protection: [
      { name: "Russia: 6 years from Russian registration (61-FZ art. 18(6), secondary sources)", kind: "rule" },
      { name: "Ukraine, Belarus, Moldova: no verified rule", kind: "none" },
    ],
    extension: [{ name: "Patent term extensions for medicines: not read", kind: "none" }],
  },
];

const BADGE: Record<S["kind"], { label: string; tone: string }> = {
  auto: { label: "Automatic", tone: "bg-[#E8F3EC] text-[#256B42]" },
  copy: { label: "PIT copy", tone: "bg-[#FFF3DC] text-[#8a5a00]" },
  rule: { label: "Rule", tone: "bg-[#E9EEF3] text-ink" },
  none: { label: "Not available", tone: "bg-sand text-mute" },
};

function Cell({ items }: { items: S[] }) {
  return (
    <ul className="space-y-1.5">
      {items.map((s) => (
        <li key={s.name} className="text-[13px] leading-snug">
          <span className={`mr-1.5 inline-block rounded-full px-1.5 py-px align-[1px] text-[10.5px] font-semibold ${BADGE[s.kind].tone}`}>{BADGE[s.kind].label}</span>
          {s.href ? (
            <a href={s.href} target="_blank" rel="noopener" className="text-ink underline-offset-4 hover:text-orange-text hover:underline">
              {s.name}
            </a>
          ) : (
            <span className={s.kind === "none" ? "text-mute" : "text-ink"}>{s.name}</span>
          )}
          {s.note && <span className="text-mute"> · {s.note}</span>}
        </li>
      ))}
    </ul>
  );
}

export default function SourcesPage() {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="border-b border-black/[0.06]">
        <div className="mx-auto flex h-16 max-w-6xl items-center px-5 sm:px-8">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- PIT home */}
          <a href="/" aria-label="PIT home">
            <Logo height={26} />
          </a>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-12 sm:px-8">
        <h1 className="text-[36px] font-medium tracking-[-0.02em] text-ink">Sources</h1>
        <p className="mt-2 max-w-3xl text-[15px] text-mute">
          What PIT reads for each target country. <b className="font-semibold text-ink">Automatic</b>: read by PIT from the official source.{" "}
          <b className="font-semibold text-ink">PIT copy</b>: an official list (PDF) PIT has read, with its date.{" "}
          <b className="font-semibold text-ink">Rule</b>: written law PIT applies to an official date. <b className="font-semibold text-ink">Not available</b>: no
          automated access yet — PIT says so on the page instead of guessing.
        </p>

        <div className="mt-8 overflow-x-auto rounded-[10px] border border-line">
          <table className="w-full min-w-[980px] text-left">
            <thead className="bg-sand text-[11.5px] font-semibold tracking-[0.06em] text-mute uppercase">
              <tr>
                <th className="px-4 py-2.5">Country</th>
                <th className="px-3 py-2.5">Patents</th>
                <th className="px-3 py-2.5">Products on market</th>
                <th className="px-3 py-2.5">Data protection</th>
                <th className="px-3 py-2.5">SPC / extension</th>
              </tr>
            </thead>
            <tbody>
              {COUNTRIES.map((c) => (
                <tr key={c.country} className="border-t border-line align-top">
                  <th scope="row" className="px-4 py-3 text-[14px] font-semibold text-ink">
                    {c.country}
                  </th>
                  <td className="px-3 py-3">
                    <Cell items={c.patents} />
                  </td>
                  <td className="px-3 py-3">
                    <Cell items={c.products} />
                  </td>
                  <td className="px-3 py-3">
                    <Cell items={c.protection} />
                  </td>
                  <td className="px-3 py-3">
                    <Cell items={c.extension} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <section className="mt-10 grid gap-6 sm:grid-cols-2">
          <div>
            <h2 className="text-[16px] font-semibold text-ink">Shared by every country</h2>
            <ul className="mt-2 space-y-1.5 text-[13.5px] text-ink">
              <li>
                <a href={OPS} target="_blank" rel="noopener" className="underline-offset-4 hover:underline">EPO Open Patent Services</a>
                <span className="text-mute"> — European Patent Register, claims (molecule patent from claim 1), INPADOC families and legal events.</span>
              </li>
              <li>
                Jurisdiction registry {REGISTRY_VERSION}
                <span className="text-mute">
                  {" "}— PCT and Paris Convention dates and national-phase time limits from{" "}
                  <a href={REGISTRY_SOURCES.pctTimeLimits.url} target="_blank" rel="noopener" className="underline-offset-4 hover:underline">WIPO</a>.
                </span>
              </li>
              <li>
                Drug library <span className="text-mute">— the uploaded Excel; its possible errors are listed on the Patent library page.</span>
              </li>
            </ul>
          </div>
          <div>
            <h2 className="text-[16px] font-semibold text-ink">What PIT calculates</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[13.5px] text-ink">
              <li>Patent term: filing date (international filing date for a PCT national phase) + 20 years.</li>
              <li>Data protection end: the official first approval date + the legal period of the country.</li>
              <li>Worst case: the latest of the molecule patent, regulatory protection and every patent that could block a generic (pending and unconfirmed rights counted as in force).</li>
            </ul>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
