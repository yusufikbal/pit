# Data provenance

Every date and status PIT shows carries its source text (the line under the value, also in the PDF)
and a verification status (`verificationOf()` in `src/lib/library/entry.ts`):

| Status | Meaning | Examples |
| --- | --- | --- |
| OFFICIAL | stated by an official source | Orange Book exclusivity / patent expiry; Health Canada "data protection ends"; INVIMA / SRS list end dates; INPADOC lapse (MKLA, PG25) and fee (PGFP) events |
| CALCULATED | official inputs + applicable rule | EP / national filing (or PCT) + 20 years; EMA first authorisation + 8 / 10 years; first Customs Union authorisation + 6 years (TR); BLA licensure + 12 years (US); US continuation term from the earliest non-provisional parent |
| ESTIMATED | rests on an assumption or a missing input | Gulf families with no member in the EPO data ("would end at the latest"); worst case decided by an unconfirmed / pending / INPADOC-family right |
| UNVERIFIED | not checked against an official source | library-only values; data-protection rules without an approval date |
| CONFLICTING | sources disagree, unresolved | Canada CSP 900005 "Issued" vs CA 2601784 lapsed 31.08.2020 (INPADOC MKLA) |
| NOT_APPLICABLE | the protection does not exist (official rule) | Brazil: no regulatory data protection for human medicines (Law 10.603/2002); Türkiye: no SPC |

Rules

* Library values are never overwritten or deleted. Where official data differs, both are kept: the
  official value is shown, the library value is named in the source line, and possible library
  errors are listed only on the Patent library page (differences up to 7 days are not reported).
* A general legal rule is never turned into a product date without the official start date (e.g.
  "5 years from approval in Mexico" stays a rule — UNVERIFIED — until an approval date is found).
* A worst case is CALCULATED only when confirmed rights and official / calculated dates decide it;
  otherwise ESTIMATED.
* Copies of official files carry their edition date ("PIT copy of …", "list as of …").

Not yet built: a per-field evidence store with retrieval timestamps and history (today the evidence
is the source line built at request time plus the stored copies' dates).
