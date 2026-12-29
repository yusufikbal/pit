# Missing data — 16.12.2026

| # | Missing | Countries | Why | What would close it | Who |
| --- | --- | --- | --- | --- | --- |
| 1 | US application status, PTA, continuity | US | USPTO key not set | `USPTO_API_KEY` in Vercel (code is ready) | owner |
| 2 | Claim-level relevance of INPADOC family members | all | claims not compared yet | claims engine (EPO full text for EP / WO / CA; USPTO documents) | PIT (next) |
| 3 | National patent register status | TR, CA, BR, CO, MX, AR, CL, PE, SA, GCC | no permitted automated access found | bulletins (PDF) where published; Import Center | PIT / owner uploads |
| 4 | National SPC registers | EU states | not connected | per-office evaluation (DPMA, INPI FR, UIBM, OEPM …) | PIT |
| 5 | Mexico linkage patents | MX | PATMED detects and throttles automated clients; the Gaceta list (SIGA) is behind reCAPTCHA | PATMED Excel export → Import Center | owner + PIT |
| 6 | Products / approval dates | MX, AR, CL, PE, AE, other LA (SA: products now from SFDA open data, no dates) | no open data; DIGEMID (whole minsa.gob.pe, incl. its document repository) behind a Cloudflare block; UAE paid | official files uploaded by the owner (Import Center) | owner |
| 7 | Originator / generic / biosimilar classification | TR | TİTCK list has no flag (US: closed 17.12.2026 by the Purple Book; BR: CMED product type) | TİTCK reference lists | PIT |
| 8 | Dosage form | BR (about 670 of 9 400 active registrations) | closed for priced medicines by the CMED list (17.12.2026) and for most others by ANVISA's form code (25.12.2026); the rest have no code or one that covers several routes | — | — |
| 8a | Outcome of court cases | BR | INPI's gazette publishes the action, often not its outcome | court record by process number (manual) | user |
| 9 | Data-protection product dates | MX, CL, PE, SA, AE, CAFTA states | approval date not available | approval dates from the national product sources | PIT / owner |
| 10 | Executive regulations of UAE Decree-Law 38/2024 (data-protection periods) | AE | none found (29.12.2026); Decree 321/2020 text read (dhcc.ae scan) | UAE Legislation Portal | PIT |
| 11 | CA 2601784 / CSP 900005 conflict | CA | INPADOC lapse vs CSP "Issued" | CIPO record of the patent and the CSP | owner (CIPO check) |
