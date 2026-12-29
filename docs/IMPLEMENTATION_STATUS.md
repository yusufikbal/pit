# Implementation status — 16.12.2026

**Done** = built, tested and deployed. **Partial** = part of the brief built. **Not started** = nothing built yet.

| Brief section | Status | What exists |
| --- | --- | --- |
| 1 Audit | Done | docs/DATA_SOURCE_AUDIT.md (code + real requests) |
| 2 Source registry / acquisition engine | Partial | registry + health checks + dashboard; connectors per country with cached / stored-copy fallback. No generic multi-source fallback chain per field yet |
| 3 Türkiye | Partial | TİTCK products, INPADOC fees / lapses, data exclusivity; separate fields for validation (fee / lapse) — no TÜRKPATENT register, no originator classification, no research queue |
| 4 EU SPC / MRP-DCP | Partial | INPADOC SPC events; EMA; MRI by upload (kept in calculations) — national SPC registers not connected |
| 5 US | Partial | Orange Book, Drugs@FDA BLAs, BPCIA rule, continuation term fix, USPTO connector (needs key), Purple Book monthly file (official biologic exclusivity dates, biosimilars) |
| 6 Canada | Partial | DPD, registers, official data-protection end, CA 2601784 / CSP conflict shown as CONFLICTING — CIPO not connected |
| 7 Brazil | Done | INPI gazette (weekly index on the branch `inpi-data`), ANVISA products + CMED + ANVISA form code / reference product; Brazil in the counterparts report |
| 8 Colombia | Done (data protection, products) | INVIMA CUM; protected-entities list refreshed weekly with diff — SIC not connected |
| 9 Mexico | Not started (beyond rules) | PATMED not automatable (client-side bot detection; Gaceta behind reCAPTCHA); import not built |
| 10 AR / CL / PE | Not started (beyond rules) | DIGEMID blocked (Cloudflare on minsa.gob.pe, repository too) |
| 11 Other Latin America | Partial | El Salvador list (weekly probe); rules |
| 12 Saudi Arabia / UAE | Partial | targets, family members, coverage-gap handling, rules (SA and AE texts read); UAE patent register by PCT number (29.12.2026); SA products from SFDA open data (weekly) |
| 13 Claims comparison engine | Not started | claim 1 type of library EPs is read (compound / formulation / use …) — no family-wide comparison |
| 14 Substance identity | Partial | multilingual INN keys (EN / TR / PT / ES, salts); no CAS / UNII / InChIKey / synonyms service |
| 15 Rules engine | Partial | registry + data-protection rules with basis; verification statuses — not yet versioned per field |
| 16 Library vs sources | Partial | Patent library page (possible errors, official list updates); 7-day tolerance |
| 17 Automatic updates | Partial | daily health cron, weekly official lists; no persistent job queue |
| 18 Missing data engine | Not started | — |
| 19 Import Center | Not started | MRI and library uploads exist |
| 20 UI | Partial | country page with verification badges, PDF |
| 21 Coverage dashboard | Done | /admin/coverage |
| 22 Tests | Partial | 463 unit / regression tests; real-source checks listed in CONNECTOR_TEST_RESULTS.md |

Next steps, in order: claims comparison for INPADOC family members (largest effect on worst-case
dates), Import Center (PATMED, SFDA, DIGEMID files), USPTO activation, TÜRKPATENT
bulletins, EU national SPC registers.
