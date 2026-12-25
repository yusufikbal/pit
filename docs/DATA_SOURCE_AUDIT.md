# Data source audit — 16.12.2026

Every source PIT uses or evaluated, from the code (`src/lib/**`) and real requests made on
16.12.2026 (from the build sandbox, and from GitHub Actions for the official-list refresh).
EPO OPS needs credentials that exist only in production: its result comes from the production
health check (`/admin/coverage`, `/api/cron/source-health`).

Legend — **Access**: how PIT reads it. **Automation**: auto (live, cached) · scheduled (stored copy
refreshed on a schedule) · copy (official file read by PIT's script, committed with its date) ·
rule (law applied to an official date) · import (user uploads the official file) · none.

## Answers to the audit questions

| Question | Finding (code + tests) |
| --- | --- |
| Sources that really work | EPO OPS (register, families, legal events, claims), EMA medicines report, openFDA Orange Book, openFDA Drugs@FDA, Health Canada DPD API, Health Canada RICD / CSP / Patent Register, TİTCK list, ANVISA CSV, INVIMA CUM (Socrata), INVIMA protected list (PDF), SRS list (PDF), WIPO tables. All returned valid content on 16.12.2026. |
| Fed only from static files | Health Canada registers fall back to `src/lib/canada/snapshot.json` when canada.ca is unreachable; jurisdiction registry (`registry.ts`, WIPO values read by hand); data-protection lists (`protectedLists.json`, now refreshed weekly by GitHub Actions); world map. |
| Queried in real time | EPO OPS, openFDA (Orange Book, Drugs@FDA), DPD API, INVIMA CUM API, EMA report (12 h cache), TİTCK / ANVISA (stored copy refreshed every 3 / 7 days). |
| Missing or wrong data | Gulf countries: EPO coverage of SA / AE / GC documents is very incomplete (pages read "nothing found" until 16.12.2026 — fixed). US related applications produced terms in 2045–2046 because continuations were counted from their own filing date — fixed (earliest non-provisional / PCT parent, 35 U.S.C. 154(a)(2)). Canada data protection was computed (NOC + 8 years) although the register states the end date — fixed. ANVISA has no dosage form. INVIMA PDF rows that wrap lose part of a combination name. |
| APIs available but unused | USPTO Open Data Portal (now coded, needs `USPTO_API_KEY`); CIPO open data (not evaluated in depth); EPO Register "Federated Register" pages (scraping register.epo.org is excluded by owner decision). |
| Empty results caused by parsing / matching | Fixed: Portuguese / Spanish / Turkish INN spellings (`src/lib/inn.ts`), INVIMA free-text ingredients ("X SODICO 52.6 MG EQUIVALENTE A …"), INVIMA monthly format (ISO dates). Known: INVIMA misspelling "RILATLIMAB" for relatlimab. |
| Old endpoints | None found in use. WIPO PCT pages moved to `/en/web/pct-system/…` (registry source URLs updated). |
| API keys | EPO OPS (consumer key / secret, set), USPTO ODP (`USPTO_API_KEY`, not yet set), Resend (optional mail). |
| Queried more than needed | Family data per EP was fetched again on every drug page; it is cached (3 days) in `persistent()`; DPD and INVIMA results are cached 24 h; USPTO answers 7 days. |
| Values produced by assumption | Patent terms (filing + 20 years, labelled CALCULATED), data protection from first approval + legal period (CALCULATED), Gulf "would end at the latest" (ESTIMATED), unconfirmed rights counted in the worst case (ESTIMATED). Every value now carries its verification status. |

## Sources

| Country | Authority | Official URL | Data | Access | Auth | Implementation | Test 16.12.2026 | Coverage | Limitations | Alternatives | Automation | Recommendation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| INT | EPO | ops.epo.org | Register, INPADOC families + legal events, claims | REST | OAuth client credentials | `src/lib/epo`, `src/lib/services` | production only (credentials) — see /admin/coverage | worldwide DOCDB; national legal events as reported | weekly quota; TR / SA / AE / GC sparse | PATENTSCOPE (no free legal-status API) | auto | keep; claims engine next |
| INT | WIPO | wipo.int PCT tables, WIPO Lex | PCT dates, time limits, reservations, Paris dates, laws | HTML | none | `registry.ts` (by hand) | OK, 105 KB | all PCT states | manual re-read | — | copy | yearly re-check |
| TR | TİTCK | titck.gov.tr/dinamikmodul/85 | licensed products (weekly Excel) | bulk file | none | `src/lib/turkey` | OK, list page 1.4 MB, xlsx 2.7 MB, 23 259 rows | all licensed human medicines | no originator flag | reference / equivalent lists, SGK EK-4/A | scheduled (3 days) | add reference-product lists |
| TR | TÜRKPATENT via EPO | ops.epo.org | annual fees (PGFP), lapses (PG25) | REST | OAuth | `nationalStatus.ts` | production | EP patents TÜRKPATENT reports | no report ≠ not validated | TÜRKPATENT bulletins (PDF) | auto | keep |
| TR | TÜRKPATENT | turkpatent.gov.tr | register | portal (e-Devlet) | session | — | not automatable | — | no public API / bulk | Resmi Patent Bülteni | none | evaluate bulletin PDFs |
| EU | EMA | medicines-output-medicines-report_en.xlsx | central authorisations | bulk file | none | `src/lib/ema` | OK, 911 KB | central procedure | no national MA | MRI exports, national DBs | auto | keep |
| EU | HMA / CMDh | mri-production.cts-mrp.eu | MRP / DCP products | upload | anti-bot token | `src/lib/mri` | not called (owner decision: no workaround) | uploaded exports | manual export | national agencies | import | keep import |
| EU | National offices | DPMA, INPI, UIBM, OEPM … | SPC registers | — | — | — | not connected | — | — | INPADOC SPC events (used) | none | per-office evaluation |
| US | FDA | api.fda.gov/drug/orangebook | products, patents, exclusivities | REST | none | `src/lib/us` | OK | all OB products | listed patents only | — | auto | keep |
| US | FDA | api.fda.gov/drug/drugsfda | BLAs | REST | none | `drugsFda*.ts` | OK | CDER BLAs | reference flag unreliable for BLAs | Purple Book | auto | Purple Book connected (17.12.2026) |
| US | FDA | purplebooksearch.fda.gov/downloads → www.accessdata.fda.gov CSV | licensed biologics, 351(a)/(k), reference product / interchangeable / orphan exclusivity | monthly bulk file | none | `src/lib/us/purpleBook*.ts` | OK (November 2026 file, 868 BLAs) | all FDA-licensed biologics | exclusivity date published only where FDA determined it | — | scheduled (7 days) | — |
| US | USPTO | api.uspto.gov/api/v1/patent/applications | status, continuity, PTA | REST | API key (X-API-KEY) | `uspto*.ts`, `/api/us-status` | routes + header verified (401/403); data needs key | all US applications | key pending | — | auto (key-gated) | set USPTO_API_KEY |
| CA | Health Canada | health-products.canada.ca/api/drug | DPD products | REST | none | `dpd*.ts` | OK | all DINs | status date ≠ first approval | — | auto | keep |
| CA | Health Canada | canada.ca registers | data protection, CSP, Patent Register | HTML | none | `src/lib/canada` | OK (pr-rdb 120 KB) | all listed | canada.ca sometimes unreachable from Vercel (snapshot) | — | auto | keep |
| CA | CIPO | ic.gc.ca CPD | patent status | — | — | — | not connected | — | interactive | CIPO open data | none | evaluate open data |
| BR | ANVISA | dados.anvisa.gov.br | registered medicines (CSV 46 MB) | bulk file | none | `src/lib/brazil` | OK | 29 488 registrations | no dosage form | CMED, ANVISA form code | scheduled (7 days) | — |
| BR | ANVISA / CMED | dados.anvisa.gov.br/dados/TA_PRECO_MEDICAMENTO.csv | priced presentations: dosage form, product type | bulk file (17 MB; UTF-8 since the December 2026 edition, before that Latin-1: detected) | none | `src/lib/brazil/cmed*.ts` | OK (09.10.2026 edition, 9 080 registrations) | medicines with a regulated price | unpriced registrations missing | — | scheduled (7 days) | — |
| BR | ANVISA | dados.anvisa.gov.br/dados/CONSULTAS/PRODUTOS/TA_CONSULTA_MEDICAMENTOS.CSV | reference product, dosage-form code | bulk file (115 MB) | none | `src/lib/brazil/fetch.ts` | OK (24.12.2026, 9 925 active registrations) | active registrations | codes have no published list (route learned from priced registrations) | — | weekly (after a Brazil search; ANVISA does not answer GitHub Actions) | — |
| BR | INPI | revistas.inpi.gov.br/rpi (txt/P&lt;issue&gt;.zip) | every patent dispatch: status, appeals, nullity, court notices, divisionals, PCT numbers | bulk file (weekly, about 1 MB) | none | `scripts/inpi-gazette.py`, `src/lib/brazil/inpi*.ts` | OK (issues 1878–2920, about 139 000 pharmaceutical applications) | A61K/P/M/J/L, C07, C12N/P | court outcomes, paid fees | busca.inpi.gov.br | weekly (GitHub Actions) | — |
| CO | INVIMA | datos.gov.co i7cb-raxc | registrations (CUM) | Socrata API | none | `src/lib/colombia` | OK | current + renewal | free-text INN | — | auto | keep |
| CO | INVIMA | invima.gov.co registros page | protected entities (monthly PDF) | PDF | none | `scripts/update-protected-lists.py` + GitHub Actions | OK; GitHub run 16.12.2026 succeeded (unchanged) | entities under Decree 2085 | wrapped rows | — | scheduled (weekly) | keep |
| SV | SRS | srs.gob.sv | data-protection list (PDF) | PDF | none | same script | OK (Mar 2026 edition) | listed products | no index page; new editions found by address pattern | — | scheduled (weekly probe) | keep |
| MX | IMPI | patmed.impi.gob.mx | linkage patents | SPA + API (XSRF token) with client-side bot detection (webdriver / headless / "bot" user agents) and request throttling | — | — | page OK; not automated: the operator excludes automated clients. Gaceta list on SIGA behind reCAPTCHA v3 | — | — | manual Excel export | import | Import Center |
| MX | COFEPRIS | gob.mx/cofepris | registrations | viewer | — | — | no bulk data | — | — | — | none | — |
| PE | DIGEMID | digemid.minsa.gob.pe | data-protection PDF | PDF | — | — | HTTP 403 — Cloudflare block page ("Sorry, you have been blocked"); the DIGEMID repository API (api-repositorio-digemid.minsa.gob.pe) is blocked the same way (17.12.2026) | — | blocks automated requests | datosabiertos.gob.pe (no DIGEMID dataset found) | none | Import Center (file downloaded in a browser) |
| SA | SFDA | sfda.gov.sa/ar/open-data | registered human medicines (local + imported Excel, edition 2023) | bulk file | none | `src/lib/saudi` | OK — 9 621 products (Ozempic, Rybelsus, Jardiance, Synjardy, Dovato found) | registered human medicines | no approval dates, form only in trade names | Drugs List page (CAPTCHA fields on its filter: not used) | scheduled (7 days) | keep |
| AE | EDE / MOHAP | mohap.gov.ae | price list of registered medicines | paid request | — | — | not open | — | 500 AED | — | none | owner decision |
