# Connector test results — 16.12.2026

## Real requests (sandbox, Node fetch, 40 s timeout)

| Source | Result | HTTP | Size | Time |
| --- | --- | --- | --- | --- |
| EMA medicines report (xlsx) | OK | 200 | 911 069 B | 965 ms |
| openFDA Orange Book (semaglutide) | OK | 200 | 3 602 B | 281 ms |
| openFDA Drugs@FDA BLA (adalimumab) | OK | 200 | 6 963 B | 131 ms |
| Health Canada DPD API (semaglutide) | OK | 200 | 6 560 B | 168 ms |
| TİTCK list page (xlsx link) | OK | 200 | 1 378 456 B | 8 957 ms |
| INVIMA CUM (datos.gov.co) | OK | 200 | 843 B | 240 ms |
| INVIMA registrations page (protected list links) | OK | 200 | 495 660 B | 483 ms |
| SRS El Salvador list PDF (Mar 2026) | OK | 200 | 158 231 B | 149 ms |
| WIPO PCT contracting states | OK | 200 | 104 932 B | 910 ms |
| Health Canada RICD (pr-rdb) | OK | 200 | 120 048 B | 546 ms |
| SFDA drugs list page | page OK; filter not automated (CAPTCHA fields) | 200 | 73 906 B | 1 389 ms |
| DIGEMID datos de prueba PDF | **FAIL** — Cloudflare block page | 403 | 4 544 B | 124 ms |
| SFDA open data (Arabic pages, human-medicine Excel files) | OK — local 169 958 B, imported 582 978 B; 9 621 products parsed | 200 | — | — |
| IMPI PATMED page | page OK; not automated — the application checks for webdriver / headless / bot user agents and throttles requests | 200 | 3 483 B | 360 ms |
| IMPI SIGA (Gaceta) | page OK; reCAPTCHA v3 — not automated | 200 | 9 233 B | — |
| DIGEMID repository API (api-repositorio-digemid.minsa.gob.pe) | **FAIL** — same Cloudflare block ("You are unable to access minsa.gob.pe") | 403 | 4 548 B | — |
| FDA Purple Book downloads page + November 2026 CSV | OK — 868 BLAs; reference product exclusivity for 36 products (e.g. Eylea 18.05.2024, Perjeta 08.06.2024) | 200 | 49 038 B / 487 888 B | — |
| ANVISA CMED price list (TA_PRECO_MEDICAMENTO.csv, 09.10.2026) | OK — 26 635 presentations, 9 080 registrations; route group read for 98.6 % (semaglutide: Ozempic SOL INJ, Rybelsus COM) | 200 | 17 148 070 B | — |
| INPI gazette (revistas.inpi.gov.br, RPI 1878–2920) | OK — 1 043 issues read; status agrees with the EPO on 12 medicine families where both have one; adds later decisions, e.g. BR112015018252 annulled 16.07.2024 (EPO: granted) | 200 | 0.5–1.3 MB per issue | — |
| ANVISA TA_CONSULTA_MEDICAMENTOS.CSV (24.12.2026) | OK — 9 925 active registrations with reference product or form code; form of 1 346 unpriced registrations resolved | 200 | 115 MB | about 21 s |
| USPTO ODP `/applications/{n}`, `/continuity`, `/adjustment`, `/search` | routes exist (401 without key; unknown route 403); `X-API-KEY` read (wrong key → 403) | — | — | — |

Live data checks made during development (production APIs, 15–16.12.2026): TİTCK semaglutide
injection → 17 products (Ozempic 17.05.2022, Wegovy, Poviztra); ANVISA semaglutide → 22
registrations; DPD semaglutide injection → 45 products; INVIMA CUM semaglutide → 5, Dovato → 1;
Drugs@FDA adalimumab → 11 BLAs.

EPO OPS: production only (credentials). Run "Check sources now" on `/admin/coverage` for its result.

## GitHub Actions

`Official lists` run 49776746737 (16.12.2026, manual): success — "CO: unchanged (2026-09-30)",
"SV: no edition newer than 2026-03-31 found at the usual address", no commit.

## Unit / regression tests

`npx vitest run`: 463 passed (54 files). Regression cases include: semaglutide injection vs tablet
products (TİTCK, DPD, INVIMA route filter); CA 2601784 lapsed with CSP 900005 (CONFLICTING);
Türkiye EP patents with unknown validation (fees / lapses from INPADOC); US continuations (earliest
non-provisional parent, provisional ignored); Gulf families with no member; INVIMA list (protected,
under study, combination, ended protection); library differences up to 7 days not reported.

Test fixtures for the USPTO parser are test-only (documented answer shape); no mock data is used
in production results.
