# Missing data — 16.12.2026

| # | Missing | Countries | Why | What would close it | Who |
| --- | --- | --- | --- | --- | --- |
| 1 | US application status, PTA, continuity | US | USPTO key not set | `USPTO_API_KEY` in Vercel (code is ready) | owner |
| 2 | Claim-level relevance of INPADOC family members | all | claims not compared yet | claims engine (EPO full text for EP / WO / CA; USPTO documents) | PIT (next) |
| 3 | National patent register status | TR, CA, BR, CO, MX, AR, CL, PE, SA, AE | no permitted automated access found | bulletins (PDF) where published; Import Center | PIT / owner uploads |
| 4 | National SPC registers | EU states | not connected | per-office evaluation (DPMA, INPI FR, UIBM, OEPM …) | PIT |
| 5 | Mexico linkage patents | MX | PATMED API token | PATMED Excel export → Import Center | owner + PIT |
| 6 | Products / approval dates | MX, AR, CL, PE, AE, other LA (SA: products now from SFDA open data, no dates) | no open data; DIGEMID behind a Cloudflare block; UAE paid | official files uploaded by the owner (Import Center) | owner |
| 7 | Originator / generic / biosimilar classification | TR, US (BLA) | TİTCK list has no flag; Drugs@FDA reference flag weak | TİTCK reference lists; FDA Purple Book | PIT |
| 8 | Dosage form | BR | not in ANVISA CSV | CMED price list | PIT |
| 9 | Data-protection product dates | MX, CL, PE, SA, AE, CAFTA states | approval date not available | approval dates from the national product sources | PIT / owner |
| 10 | Official text of UAE data-protection rule | AE | not read | UAE Legislation Portal | PIT |
| 11 | CA 2601784 / CSP 900005 conflict | CA | INPADOC lapse vs CSP "Issued" | CIPO record of the patent and the CSP | owner (CIPO check) |
