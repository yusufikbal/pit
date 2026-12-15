import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/DataNotices";
import { Logo } from "@/components/Logo";
import { getHealthCanadaRegisters } from "@/lib/canada/fetch";
import { HC_CSP_URL, HC_RICD_URL } from "@/lib/canada/register";
import { HC_PATENT_REGISTER_PAGE } from "@/lib/canada/patentRegister";
import { formatDate, formatDateTime } from "@/lib/dates";
import { EMA_MEDICINES_URL } from "@/lib/ema/medicines";
import { EMA_ORPHAN_URL, IRIS_ORPHAN_REGISTER } from "@/lib/ema/orphan";
import { NATIONAL_OFFICE } from "@/lib/latin/buildLatin";

export const metadata: Metadata = { title: "Sources — PIT", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function SourcesPage() {
  const hc = await getHealthCanadaRegisters();
  const hcState = (asOf: string | null) =>
    hc.source === "live"
      ? `Read from canada.ca every 12 hours (last ${formatDateTime(hc.retrievedAt!)}).`
      : `canada.ca could not be read just now; PIT uses its copy of ${formatDate(asOf)}.`;

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="border-b border-black/[0.06]">
        <div className="mx-auto flex h-16 max-w-4xl items-center px-5 sm:px-8">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- PIT home */}
          <a href="/" aria-label="PIT home">
            <Logo height={26} />
          </a>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-12 sm:px-8">
        <h1 className="text-[36px] font-medium tracking-[-0.02em] text-ink">Sources</h1>
        <p className="mt-2 text-[15px] text-mute">Where PIT takes its data from, and what it calculates itself.</p>

        <div className="mt-10 divide-y divide-line border-y border-line">
          <Source
            name="European Patent Office · Open Patent Services"
            href="https://www.epo.org/en/searching-for-patents/data/web-services/ops"
            items={[
              ["European Patent Register", "PIT Europe: status, timeline, time limits, opposition, appeal"],
              ["Published data", "Claims and claim drawings"],
              ["INPADOC family and legal events", "PIT Canada, PIT Latin, PIT Global; in PIT Drug: Canada and Latin America patents, granted SPCs"],
            ]}
            note="Read live on each search."
          />
          <Source
            name="European Medicines Agency · Medicines data"
            href={EMA_MEDICINES_URL}
            items={[["Centrally authorised human medicines", "PIT Drug · Europe: first EU authorisation, data exclusivity, market protection, orphan exclusivity"]]}
            note="Refreshed every 12 hours. Data protection (8 years), market protection (10 years, + 1 year for a qualifying new indication) and orphan market exclusivity (10 years, orphan indication only) are separate protections; orphan exclusivity does not replace data protection."
          />
          <Source
            name="European Medicines Agency · Orphan designations"
            href={IRIS_ORPHAN_REGISTER}
            items={[
              ["Public register of orphan designations (IRIS)", "PIT Drug · Europe: designations of the active substance, with status (designated, withdrawn, expired)"],
              ["Data file", "EMA orphan designation report (Excel), read by PIT", EMA_ORPHAN_URL],
            ]}
            note="Refreshed every 12 hours."
          />
          <Source
            name="HMA · Mutual Recognition Index (MRI)"
            href="https://mri-production.cts-mrp.eu/product-search"
            items={[["Decentralised and mutual-recognition products", "PIT Drug · Europe: DCP / MRP products; the first non-generic authorisation starts data protection"]]}
            note="Read from MRI exports uploaded on the Uploads page."
          />
          <Source
            name="U.S. FDA · Orange Book (openFDA API)"
            href="https://open.fda.gov/apis/drug/orangebook/"
            items={[
              ["Approved products, patents, exclusivities", "PIT Drug · United States: products, molecule / product / use patents, NCE and other exclusivities"],
              ["Patent listings", "PIT US: approved products that list a US family member"],
            ]}
            note="Read live through the openFDA API; kept for 12 hours. Paediatric (*PED) listings and PED exclusivity are not used in calculations."
          />
          <Source
            name="Health Canada · Register of Innovative Drugs"
            href={HC_RICD_URL}
            items={[["Human use", "PIT Drug · Canada: data protection"]]}
            note={hcState(hc.innovativeDrugs.asOf)}
          />
          <Source
            name="Health Canada · Register of Certificates of Supplementary Protection"
            href={HC_CSP_URL}
            items={[["Human use", "PIT Drug · Canada and PIT Canada: CSP"]]}
            note={hcState(hc.csp.asOf)}
          />
          <Source
            name="Health Canada · Patent Register"
            href={HC_PATENT_REGISTER_PAGE}
            items={[["Patents listed for drug products (human use)", "PIT Drug · Canada: listed patents; a “medicinal ingredient” patent is taken as the molecule patent"]]}
            note="Patent.zip (updated nightly by Health Canada): PIT downloads it once a day; it can also be fetched or uploaded on the Uploads page."
          />
          <Source
            name="PIT drug patent library"
            items={[["Library Excel", "PIT Drug · Türkiye and Europe: molecule patent, data protection, patent list and TR validity"]]}
            note={
              <>
                Updated by upload in the{" "}
                <a href="/uploads" className="text-ink underline underline-offset-4">
                  Uploads
                </a>
                .
              </>
            }
          />
          <Source
            name="National patent offices"
            items={Object.entries(NATIONAL_OFFICE).map(([cc, o]) => [cc, o.name, o.url] as [string, string, string])}
            note="Linked for verification. PIT does not read them."
          />
        </div>

        <h2 className="mt-12 text-[20px] font-medium text-ink">Calculated by PIT</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[14.5px] text-ink/85">
          <li>Status classification (from Register events and INPADOC legal events).</li>
          <li>Opposition and appeal time limits.</li>
          <li>Patent term end: filing date + 20 years, without extensions.</li>
          <li>
            EU, from the first EU authorisation (centralised or DCP / MRP), three separate protections: data protection 8 years (a generic
            application may be filed after it), market protection 10 years (no generic marketed before it; + 1 year for a qualifying new
            indication, not verified by PIT), and for an orphan medicine, orphan market exclusivity 10 years from its orphan authorisation, for
            the orphan indication only. Orphan exclusivity does not replace data protection.
          </li>
          <li>SPC: a country counts only when a grant is recorded; filed or refused applications are left out.</li>
          <li>
            Worst case: restrictive patents granted or pending in the country, patents that may still be validated (Türkiye) and families whose
            PCT national phase is still open (earliest priority + 30 months).
          </li>
          <li>
            Generic entry: best case = molecule patent (with SPC / CSP) and regulatory protection; worst case = also every restrictive
            patent still running (patents the library marks out of scope or not infringed are left out).
          </li>
          <li>
            Library check: the library&apos;s dates against official data. Patent ends against filing date + 20 years (Türkiye has no SPC);
            EU molecule-patent ends at most first EU authorisation + 15 years and term + 5 years (+ 6 months paediatric); EU data protection as
            above; EP numbers unknown to the EPO. Dates are compared exactly: a one-day difference is reported.
          </li>
        </ul>
        <p className="mt-6 text-[13.5px] text-mute">These are not official statements. Not legal advice; verify at the office concerned.</p>
      </main>
      <SiteFooter />
    </div>
  );
}

function Source({
  name,
  href,
  items,
  note,
}: {
  name: string;
  href?: string;
  items: ([string, string] | [string, string, string])[];
  note: ReactNode;
}) {
  return (
    <section className="py-6">
      <h2 className="text-[17px] font-medium text-ink">
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">
            {name} ↗
          </a>
        ) : (
          name
        )}
      </h2>
      <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-[14px] sm:grid-cols-[240px_1fr]">
        {items.map(([k, v, url]) => (
          <div key={k} className="contents">
            <dt className="text-mute">{k}</dt>
            <dd className="text-ink">
              {url ? (
                <a href={url} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">
                  {v} ↗
                </a>
              ) : (
                v
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[13px] text-mute">{note}</p>
    </section>
  );
}
