# Known limitations (15.12.2026)

PIT is a research aid. It does not give legal certainty or a complete patent search.

## Sources

- **EPO OPS** (families, INPADOC legal events, full-text claims): coverage of national legal events
  differs by office; an absent event does not mean nothing happened. Weekly fair-use quota applies.
- **Claims**: full text exists for EP (and some other) publications only; patents without full text
  stay "not read" and are never treated as compound or non-compound.
- **FDA Orange Book** (openFDA): lists patents the NDA holder submits; unlisted US patents are not
  covered. Dosage-form matching uses the listed form and route.
- **Health Canada**: registers read from canada.ca; when not reachable, PIT's earlier copy is used and
  its date shown.
- **EMA**: centrally authorised medicines only; national / DCP / MRP authorisations come from MRI
  exports uploaded by the user.
- **INPI (Brazil)**: status comes from the weekly gazette (pharmaceutical classes, issues since
  02.01.2007). Court cases appear when INPI is notified; their outcome is often not published.
- **No automated access** to TÜRKPATENT, IMPI, CIPO, USPTO PTA/PTE data or WIPO
  PATENTSCOPE national phase data in this version.

## Calculations

- Patent term: filing date + 20 years; for the US the earliest PCT filing claimed (an estimate:
  parent applications, PTA, PTE and terminal disclaimers not included).
- SPC: calculated maximum (authorisation + 15 y, at most term + 5 y, + 6 months paediatric) only in the
  library check; granted SPCs from INPADOC events, country by country.
- PCT national phase: 30 months from the earliest priority for all PCT countries (no per-country
  rules, no Rule 49.6 reinstatement yet); AR, BO, PY, UY, VE treated as non-PCT.
- EU: + 1 year market protection for a new indication not verified.

## Classification

- Patent type from the independent claims' wording (English, German, French). Unusual claim styles
  may read as "other" — then the patent is not used as molecule patent.
- Molecule patent identity needs a compound claim, or the library's own statement.
