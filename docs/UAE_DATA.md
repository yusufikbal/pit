# United Arab Emirates — data in PIT (29.12.2026)

## Products / marketing authorisations — EDE Registered Medical Product Directory

* Source: https://services.ede.gov.ae/drugdirectory?lang=en-US (17,200 records on 17.12.2026). List columns:
  Product name, Classification, Strength, Form, Manufacturer, Country of origin, Status, Registered On;
  filters by product name, manufacturer, active ingredient, country of origin, registration date; export
  to Excel, CSV and PDF (POST forms with an anti-forgery token; the export carries the current filters).
* robots.txt of services.ede.gov.ae: `Disallow: /drugdirectory/`. PIT therefore does not crawl the pages
  and does not call the export itself (one page was read on 17.12.2026 to learn the layout).
* Permitted path: a person downloads the official export and imports it in **Data sources › United Arab
  Emirates › Import official data** (`/admin/sources`). PIT reads XLSX, CSV or JSON, recognises the
  columns, normalises dates (dd Mon yyyy, dd/mm/yyyy, ISO, Excel serials), splits active ingredients,
  hashes each record, reports duplicates and faulty rows and shows new / changed / unchanged / removed
  records before anything is saved. A full replacement that would drop more than 20 % of the records
  needs an explicit confirmation; filtered exports are imported as partial files (merge).
* Storage (Vercel Blob, `official/AE/ede/`): `current.json`, `previous.json`, `history.json` (every
  import and failure), `changes.json` (added / changed / removed with the earlier values), `raw/<time>.json`
  (the rows of each imported file).
* "Registered On" is stored with `registration_date_type` = the record's registration date: never taken
  as the originator's first UAE authorisation.

## Data protection — legal basis (versioned table `src/lib/jurisdictions/rules.ts`)

| Instrument | What it protects | Period / trigger | Status |
| --- | --- | --- | --- |
| Federal Law 11/2021 art. 62(2) | undisclosed test data submitted for marketing approval (new chemical compounds): protection by the authorities against unlawful disclosure and commercial use | until confidentiality ends or up to 5 years from submission, whichever is shorter | official text read (WIPO Lex) |
| Ministerial Decree 321/2020 (MOHAP) | products with an active ingredient never approved before in the UAE (art. 1); applies to approvals after its publication (about October 2020), earlier ones stay under Decree 404/2000 (art. 6) | 8 years from UAE marketing approval, no generic approval before (art. 2–3); application in the last 2 years only for full manufacture in the UAE (art. 3); every generic applicant shows that the originator has no UAE patent in force (art. 4) | Arabic text read 29.12.2026 (scan published by dhcc.ae) |
| Federal Decree-Law 38/2024 art. 18, 180, 181 | documents and data of innovative medical products | periods and system left to executive regulations (none found, 21.12.2026); in force 2 January 2025; art. 180(2) keeps decisions under Law 8/2019 in force until then | official Arabic text read (FAOLEX copy) |

The 5-year and 8-year rules protect different things and are not reduced to the longer or shorter one.
PIT gives no exact UAE data-protection date: the value is **Requires manual review**; an 8-year estimate
from the earliest EDE registration found is shown only under Research estimates.

## Patents

* **UAE patent register (Ministry of Economy, IPDL)**: PIT asks the public search page
  (eservices.moec.gov.ae/patent/IPDLListingPatent) for the PCT applications of a family, one number
  per request, at most two at a time (`src/lib/gulf/ipdl.ts`, `ipdlStore.ts`). Answers are kept in the
  store 30 days (7 while pending). An answer in another shape is a failure, never "no record".
  National filings without a PCT number are not found this way. The site allows personal,
  non-commercial use of its content.
* GCC Patent Office (gccpo.org): refuses automated access; not read by PIT. Its patents (filed until
  6 January 2021) are valid in the UAE. `src/lib/gulf/gcc.ts` holds the few found as public search
  excerpts; they are shown as unverified. No entry there does not mean that no GCC patent exists.
* EPO family data: AE / GC members only where offices report them. No member found → **No record
  found** (not "no patent", not "expired"); the family term is a research estimate only.

## Estimates separated from verified values (all countries)

* Gulf rows: a family term without a national member, and restrictive families without a member, are
  research estimates — not dates, not blockers.
* Molecule patent bounded by the first approval (+ 25.5 years): research estimate only.
* TR data protection from the earliest TİTCK licence found: marked ESTIMATED (may not be the originator's).
* Earliest potential launch: molecule patent, regulatory protection and in-force compound / salt /
  combination patents only; any critical value unresolved → "Not determined".
