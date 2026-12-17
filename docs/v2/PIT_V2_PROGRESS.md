# PIT Search Engine v2 — progress

Last update: 15.12.2026. Work branch `claude/pit-v2`; each verified step is fast-forwarded to `main`
(production, Vercel) with the owner's authorisation of 15.12.2026.

## Current phase

Phases 2, 4 (registry part) and 5 (future risks) done; Phase 3 partly (Brazilian numbers, claim-verified
discovery). Next: canonical patent model, SPC records per country, research coverage, then Phase 6
(v2 interface).

## Completed (implemented, tested, deployed)

| Case | What changed | Main files |
|---|---|---|
| 1, 1b | Molecule patent needs a compound claim (all independent claims read, cached as text); date / year fits only rank candidates; peptide "analog … acylated" claims read as compound; same-term divisionals named, not a reason for review | `library/moleculeService.ts`, `moleculeFinder.ts`, `patentType.ts`, `patentTypeService.ts` |
| 2 | US molecule patent = Orange Book listing in the verified molecule family; substance flag alone = candidate for review | `library/entry.ts` (US block) |
| 3, 6 | US term from the earliest PCT filing claimed (labelled estimate); Orange Book conflicts flagged in PIT US / Latin view; pending layer separate | `latin/buildLatin.ts` (`termReference`), `LatinMode.tsx`, `DrugMode.tsx` |
| 4 | Duplicate patent mentions merged, all note lines kept (`lines`) | `library/parse.ts` (`mergeDuplicatePatents`), `store.ts` |
| 5 | TR: only validated = confirmed; "may be validated" = pending scenario; "not stated" = unresolved | `library/entry.ts` (`libraryOthers`) |
| 7 | Root cause = #1 (molecule family never seeded). Live check: finder now returns EP1863839 for Semaglutide - Injection; BR PI0607762 (granted, term 20.03.2026) is in that family | via #1 |
| 8 | Different PCT applications are related, never direct (even same day / same priority) | `latin/buildLatin.ts` (`relationOf`) |
| 9 | "Status not determined" stays unknown (unresolved), not pending | `library/entry.ts` (`PENDING`, `layerOf`) |
| 10 | One calendar date parser, day / month order inferred per column, invalid dates shown as invalid | `dates.ts`, `mri/model.ts`, `canada/patentRegister.ts` |
| 11 | EU data protection (8 y), market protection (10 y) and orphan market exclusivity separate; Sources text corrected; library check compares orphan only for values marked orphan | `library/entry.ts`, `check.ts`, `sources/page.tsx` |
| 12 | Library check compares dates exactly (1 day reported) | `library/check.ts` |
| 13 | Health Canada copy date shown beside the value; "not in the copy" = unknown, not "none" | `library/entry.ts`, `DrugMode.tsx` |
| 14 | Orange Book products filtered by the record's dosage form (route group) | `library/productForm.ts`, `entry.ts`, `moleculeService.ts`, `DrugMode.tsx` |
| 15 | PCT national phase term from the international filing date (all countries), found on live data | `latin/buildLatin.ts` (`termReference`) |
| P4 | Jurisdiction registry (WIPO data of 15.12.2026): PCT membership dates, per-country national phase limits, late entry, Rule 49.6 / 49ter.2, Paris dates; Uruguay PCT since 07.01.2025 (was treated as non-PCT) | `jurisdictions/registry.ts`, JURISDICTION_REGISTRY.md |
| P5 | Future filing risk engine (research states §18) + Future risks table on the drug page; generic entry's future layer uses it | `jurisdictions/futureRisk.ts`, `components/FutureRisks.tsx`, FUTURE_RISK_ENGINE.md |
| P3 | Historical Brazilian numbers (PI 0607762-5, BRPI0607762B1 …) searchable; live: finds the WO2006097537 family | `patentNumber.ts` |
| P6 | v2 interface, first release: v2 palette (teal accent, graphite text, neutral background) through the shared tokens; simple homepage (logo + "Search Engine v2", one search bar, compact modes, recent searches, secondary menu); compact product header with identity (ingredients · dosage form · Excel row) and country picker; product page tabs **Overview / Patents / Future risks**; Overview = country comparison table with research coverage, every value opens the evidence drawer (Esc closes), detailed tables behind a toggle; Patents = one consolidated table (library + Orange Book of the dosage form + Health Canada) with filters and drawer, source tables behind a toggle; System status page holds the EPO quota and registry info | `components/v2/CountryOverview.tsx`, `v2/PatentsTable.tsx`, `DrugMode.tsx`, `PitApp.tsx`, `app/status/page.tsx`, `globals.css` |
| — | Scenario layers: worst case = confirmed rights; pending applications, future entry (open PCT national phase) and unresolved rights shown separately; no "Now" conclusion | `library/entry.ts` (`decide`), `DrugMode.tsx` (`EstimateTable`, `EntryDate`) |

Tests: 405 passing (`npx vitest run`), production build OK. See REGRESSION_TEST_RESULTS.md.

## Outstanding (not done — do not report as done)

1. Registry: TR EPC date / validation period and holidays (Rule 80.5) not verified; historical time
   limits not versioned (only PCT membership dates are).
2. Future risks: US continuations / CIPs, restoration of priority, national first filings without EPO
   data not modelled.
3. **Canonical patent model / identity service** (application ↔ publications, BR PI formats,
   divisional / continuation links) shared by all modules; today `buildLatin` groups by application
   number only.
4. **National discovery paths** (INPI, TÜRKPATENT, USPTO PTA/PTE, WIPO PATENTSCOPE national phase):
   no authorised API wired; needs access decisions.
5. **SPC records per country** (certificate, product, MA, status) instead of INPADOC grant flags.
6. **Research coverage indicator** per country (§31) and evidence drawer (§30).
7. **v2 interface — still to do**: grouped autocomplete (substance / products / brands), product
   variant switcher (dosage form, reference product), favourite countries / saved groups, column
   configuration and sorting in the overview, grouping by family in Patents, Excel export of the
   canonical results (8 sheets), restyle of PIT Europe / US / Canada / Latin / Global result pages.
8. **Admin data-quality screen** (§37), monitoring (§36: needs a scheduler — Vercel Cron was
   removed at the owner's request for e-mail; monitoring would need a new decision).
9. Docs still to write: DATA_MODEL, COUNTRY_COVERAGE, REGULATORY_RULES, DATA_SOURCES.

## Confirmed unresolved problems

- The live library check report (Uploads) was run before these fixes: it must be run again.
- EP4106724 (case 5): whether a Turkish validation exists or is still possible is not determined —
  shown as unresolved, needs the EP grant status and TÜRKPATENT data.
- US terms are estimates (parent chains, PTA, PTE, terminal disclaimers not available).
- EU "+1 year" market protection for a new indication is not verified.

## Live verification (15.12.2026, production)

- `/api/molecule-patent` Semaglutide - Injection and - Tablet → EP1863839, VERIFIED (claims the
  compound; EU date within the SPC period); divisional EP2322546 named.
- Semaglutide - Injection page: US molecule 05.12.2031 (US8129343, in the molecule family); US
  confirmed worst case from an injection listing (US11318191), oral patents gone; Brazil:
  BR112022013795 pending scenario, BR112022013746 unresolved (other PCT).

- `/api/latin?number=PI 0607762-5` → WO2006097537 family (59 members), BR PI0607762 granted, term 20.03.2026.

## Next actions

1. Re-run Library check; review the Future risks table on production with real products.
2. SPC / CSP records per country; research coverage indicator per country (§31).
3. Phase 6 continued: grouped autocomplete, canonical Excel export, remaining module pages.

## Rollback

Every step is one commit on `main`. To roll back a step: `git revert <commit>` and push (Vercel
redeploys). No stored data was migrated: the library, MRI and register files in Blob are unchanged;
new caches use new keys (`patent-claims-v3`, `molecule-patents-v3.json`), old keys are simply unused.

## v3 — three modules (15.12.2026)

The separate modes (Global Patent Search, PIT Europe / US / Canada / Latin America, mode switch)
were removed. One search box routes by what is typed (`src/lib/search/router.ts`):

| Input | Module |
| --- | --- |
| Any patent number (EP, WO/PCT, US, CA, BR incl. "PI 0607762-5", national) | **PIT Patent Search** — status in each target country, EP register detail below (timeline, opposition, appeal, claims) |
| Drug, active ingredient or brand | **PIT Drug Search** — overview: molecule patent · SPC / extension · product on market · data protection · restrictive patents · earliest generic entry · coverage |
| A question ("semaglutide tr ne zaman bitecek") | **PIT Advisor** — the drug page with an answer card for the asked countries and topics |

Target countries: Türkiye, European Union, United States, Canada, Latin America (one group), All.
Old addresses (`?global=`, `?latin=`, `?us=`, `?canada=`, `?drug=`) open the new modules.

The Advisor is rule-based: it reads the same rows as the overview, so it never states a value the
page does not show. Values PIT has no source for read "No source" (Türkiye and Latin American product
registers, Latin American term extensions); Türkiye has no SPC system.

## Country pages and PIT worst case (15.12.2026)

- The drug overview is one page per country: molecule patent · SPC / extension · product on market ·
  data protection, then **Worst case** with every patent that could block a generic.
- Each blocking patent carries PIT's assessment: *In force* (granted / validated / fee paid),
  *Pending* (application, counted as if granted), *Not confirmed* (status not reported, counted as in
  force), *Related* (other application of a restrictive family, counted until claims are compared),
  *May be filed* (filing route still open). No row reads "Assessment incomplete"; the date counting
  confirmed rights only is shown beside the worst case.
- Türkiye: TÜRKPATENT reports annual fees (PGFP) and lapses (PG25) to the EPO; PIT reads them per EP
  (`src/lib/epo/nationalStatus.ts`). An EP with no B publication is an application (pending).
- Molecule patent per country from the family, also when it ended (e.g. CA 2601784 lapsed 31.08.2020).
  A Health Canada listing / CSP resting on a patent the EPO data shows as lapsed is flagged, not trusted.
- Latin American data protection: legal rule and basis where PIT has one (`jurisdictions/dataProtection.ts`).
- Library differences of up to 7 days are not reported; library issues are listed only on /library.

## Two modules, country first, PDF, Türkiye products (15.12.2026)

- PIT Advisor removed; a typed question opens Drug Search for the drug and country it names.
- Drug Search always asks the country first (world map; Latin America as one group or per country).
- PDF download (text PDF, Noto Sans embedded) for each Drug Search country result and each Patent Search result.
- Türkiye products: weekly TİTCK "Ruhsatlı Beşeri Tıbbi Ürünler Listesi", read automatically
  (`src/lib/turkey`), stored as a copy in Blob storage; the copy is used when TİTCK cannot be read.
- Türkiye data exclusivity: 6 years from the first authorisation in the Customs Union (EU or TR).
- Blocking patents link to Patent Search; MRI wording and the Excel row number removed from the pages.

## National product registers (15.12.2026)

| Country | Source (automatic) | What PIT shows |
| --- | --- | --- |
| Türkiye | TİTCK Ruhsatlı Beşeri Tıbbi Ürünler Listesi (weekly Excel) | first licence, every brand and holder, suspended licences |
| Brazil | ANVISA open data DADOS_ABERTOS_MEDICAMENTOS.csv (streamed, weekly) | first registration, active registrations with ANVISA category (no dosage form in the data) |
| Canada | Health Canada Drug Product Database REST API | every DIN with company, DPD status (Marketed / Approved / Dormant …), route |
| Colombia | INVIMA Código Único de Medicamentos on datos.gov.co (Socrata) | current and in-renewal registrations with holder, date, form, route |
| United States | FDA Orange Book + Drugs@FDA (BLA) | reference products; biologics with BPCIA 12-year exclusivity |
| European Union | EMA medicines data | reference medicine, all centrally authorised medicines |

No automated source found (shown as "No source"): Mexico (COFEPRIS offers a search viewer only),
Argentina (ANMAT open data last updated 2018), Chile (ISP, no open data), Peru (DIGEMID publishes PDFs),
the other Latin American countries. USPTO status / PTE needs an API key (not provided).

## 16.12.2026

- INPADOC family members (other applications of a restrictive family) are listed right after the
  direct applications, with the same weight, on drug pages, in Patent Search and in the PDF.
- Saudi Arabia added as a target country: SA and GCC Patent Office (GC) family members, molecule
  patent counterpart, data protection rule (at least 5 years, Regulations for the Protection of
  Confidential Commercial Information 2005, art. 5, read on WIPO Lex), registry entry (PCT
  03.08.2013, 30 months; Paris 11.03.2004, WIPO). SFDA's drugs list blocks automated download.
- Sources page rebuilt as one table per country (Automatic / PIT copy / Rule / Not available).
- Official data-protection lists (PDF → `src/lib/jurisdictions/protectedLists.json`, built with
  `scripts/update-protected-lists.py`): Colombia INVIMA (monthly, copy of 30.09.2026) and
  El Salvador SRS (copy of 03.2026). Protected entities get their official end date; requested ones
  read "under study".
- Not automated (by design): IMPI PATMED (anti-forgery token), SFDA (bot challenge), DIGEMID (403).

## 16.12.2026 (2)

- Sign-in required again (user name `ertem`, same password hash); robots.txt allows no crawler.
- Drug page: single country view (Patents and Future risks tabs removed: they repeated the
  country's blocking-patent list and its "May still be filed" group, and showed EP patents on
  non-European countries).
- Saudi Arabia analysis: the EPO data holds few or no SA / GCC (GC) members for most families, so the
  page read "nothing found" — a coverage gap, not an absence. Now a family with no member there
  counts as possibly in force until its term; the molecule patent shows its latest possible end.
- United Arab Emirates added (AE + GC members; PCT 10.03.1999, 30 months; Paris 19.09.1996, WIPO;
  data protection 8 years from UAE approval, Ministerial Decree 321/2020 — secondary sources).

## 17.12.2026 — closing gaps without manual uploads

* FDA Purple Book connected (monthly file from purplebooksearch.fda.gov; PIT copy refreshed weekly):
  351(a) / 351(k) licence types, biosimilars and interchangeables, FDA reference product exclusivity
  dates (OFFICIAL; BPCIA 12-year calculation only when FDA publishes no date), first-interchangeable
  and orphan exclusivity shown in the US product cell.
* CMED price list (dados.anvisa.gov.br) joined to ANVISA registrations by the 9-digit registration:
  dosage form and product type per registration; Brazil products are now matched to the record's
  form (unpriced registrations kept, form unknown).
* Re-checked the remaining blocked sources: DIGEMID (Cloudflare blocks all of minsa.gob.pe, including
  the document repository API), PATMED (client-side bot detection and throttling), IMPI Gaceta on SIGA
  (reCAPTCHA v3). Not automated — the operators exclude automated access.
