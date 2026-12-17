# Regulatory rules applied by PIT

Status of each rule: **verified** = read in the official legal text or an official register on the
date given; **secondary** = from secondary sources only (law firms, agencies' summaries), shown as
such on the page.

| Country | Protection | Rule PIT applies | Reference date | Legal basis | Status |
| --- | --- | --- | --- | --- | --- |
| EU | Data / market protection | 8 years data, 10 years market (+1 new indication, not verified per product) | first EU authorisation (EMA; MRI exports when uploaded) | Directive 2001/83/EC art. 10(1), Regulation 726/2004 art. 14(11) | verified (legislation), product dates CALCULATED |
| EU | Orphan market exclusivity | 10 years, orphan indication only | orphan MA | Regulation 141/2000 art. 8 | verified |
| TR | Data exclusivity | 6 years from the first authorisation in the Customs Union, limited to the patent period | earliest EU or TR authorisation | Beşeri Tıbbi Ürünler Ruhsatlandırma Yönetmeliği (data exclusivity article) | secondary (article number not re-read) |
| TR | SPC | none | — | no SPC law | verified |
| US | NCE etc. | as listed in the Orange Book | — | 21 U.S.C. 355 | OFFICIAL per product |
| US | Biologics | 12 years from first licensure | BLA original approval (Drugs@FDA) | 42 U.S.C. 262(k)(7) (BPCIA) | verified (statute) |
| US | Patent term | 20 years from the earliest US non-provisional / PCT application claimed; PTA from USPTO when the key is set; PTE as listed in the Orange Book | — | 35 U.S.C. 154(a)(2), 154(b), 156 | verified |
| CA | Data protection | end date as stated in the Register of Innovative Drugs | — | Food and Drug Regulations C.08.004.1 | OFFICIAL per product |
| CA | CSP | as in the CSP register; effect checked against patent status | — | Patent Act ss. 104–134 | OFFICIAL / CONFLICTING |
| BR | Data protection | none for human medicines | — | Law 10.603/2002 (veterinary, agrochemical) | verified |
| CO | Data protection | official list of protected entities (end dates); otherwise 5 years from approval | INVIMA list | Decree 2085/2002 | OFFICIAL (list) |
| SV | Data protection | official SRS list (end dates) | SRS list | CAFTA-DR art. 15.10 | OFFICIAL (list) |
| MX | Data protection | 5 years from approval — rule only, no product date | — | USMCA art. 20.48; COFEPRIS practice | secondary |
| CL | Data protection | 5 years from approval — rule only | — | Law 19.039 arts. 89–91 | secondary |
| PE | Data protection | 5 years from approval — rule only | — | Legislative Decree 1072 | secondary |
| AR | Data protection | none (confidentiality only) | — | Law 24.766 | secondary |
| PA, CR, DO, GT, HN, NI | Data protection | 5 years from approval — rule only | — | US-Panama TPA / CAFTA-DR art. 15.10 | secondary; membership alone never yields a date |
| SA | Data protection | at least 5 years from approval | approval in the Kingdom | Regulations for the Protection of Confidential Commercial Information (2005), art. 5 — WIPO Lex text read 16.12.2026 | verified (text) |
| AE | Data protection | up to 5 years from submission (law) / 8 years from UAE approval (decree) — texts differ | UAE approval / submission (not in PIT's sources) | Federal Law No. 11 of 2021 art. 62(2) (official text, WIPO Lex); Ministerial Decree 321/2020 (MOHAP) | law verified 17.12.2026; decree secondary only (uaelegislation.gov.ae blocks automated access) |
| SA | Patent term extension | exists for approval delay | — | Patent Law implementing regulations | secondary, not modelled |

Jurisdiction registry (`src/lib/jurisdictions/registry.ts`, version 2026-12-15, Gulf entries added
16.12.2026): PCT membership dates and national phase limits from WIPO tables; Paris Convention dates
from WIPO Lex.

## SPC applications (decision 17.12.2026)

An SPC application recorded in the EPO legal-status data (INPADOC) is counted as if granted, unless a
later refusal, withdrawal or end is recorded for that country. When a granted or pending SPC is on
record for the molecule patent, Europe's molecule-patent date is the SPC end: first EEA authorisation
+ 15 years, at most patent term + 5 years (Regulation (EC) 469/2009, art. 13; paediatric extension not
added). A date resting only on an application is marked ESTIMATED; a granted one CALCULATED. The
library check reports a library date equal to the patent term as an error when an SPC is on record.
Coverage limit: offices that do not report SPC events to the EPO are not seen (national registers are
not searched).

## Molecule patent without a known number (decision 17.12.2026)

When no molecule patent is identified for a single substance, PIT bounds it by the substance's earliest
known approval (Drugs@FDA original approval, EMA, MRI, TİTCK — the earliest found). A compound patent
must be filed before the first approval and runs at most 20 years, + 5 years extension (SPC / PTE) +
6 months paediatric. When the first approval + 25 years 6 months has passed, the molecule patent is
shown as ended (CALCULATED). Example: leuprolide, FDA NDA 019732 approved 26.01.1989 → ended by
26.07.2014. A later first approval proves nothing; the library value is then kept.

## Other names of the same substance

US adopted names, national spellings and known misspellings in the library are mapped to the EU name
before matching (e.g. leuprolide / leuprolid → leuprorelin, albuterol → salbutamol); FDA look-ups use
the US name. Hybrid, generic, biosimilar and informed-consent medicines (EPAR overview) are never the
reference for EU data protection.
