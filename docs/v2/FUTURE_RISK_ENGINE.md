# Future filing risk engine

File: `src/lib/jurisdictions/futureRisk.ts` · tests: `src/lib/jurisdictions/__tests__/futureRisk.test.ts`.
Shown on the drug page as **Future risks**; also feeds the "Future entry" column of the PIT estimate.

## Input

One invention = one EP patent's family as PIT reads it (EPO OPS family + INPADOC: national members,
PCT application, earliest priority, EP filing and grant publication), one country, today's date, and
for Türkiye the library's TR status. Inventions listed: the molecule patent and the library's
restrictive patents.

## States (several can apply)

| State | When |
|---|---|
| NATIONAL_FILING_CONFIRMED | A direct member (same PCT / same priorities) exists in the country, or TR validated in the library |
| DIVISIONAL_POSSIBLE | That member is pending (term would run from the parent's filing date) |
| PCT_NATIONAL_PHASE_OPEN | No direct member; the country was a PCT state on the international filing date; ordinary or late-entry deadline not passed |
| RESTORATION_POSSIBLE | Deadline passed; Rule 49.6 applies in the country; at most 12 months after the deadline — exceptional, conditions apply, never an extension |
| REPORTING_DELAY_POSSIBLE | Deadline passed less than 18 months ago: a national entry may exist and not be in the EPO data yet |
| ENTRY_WINDOW_CLOSED | Ordinary window closed (never read as "no national filing") |
| NO_NATIONAL_RECORD_FOUND | Window long closed and no member on record |
| PARIS_PRIORITY_WINDOW_OPEN | Earliest priority + 12 months not passed: direct filing claiming priority (non-PCT countries included) |
| EP_VALIDATION_POSSIBLE | Türkiye: EP filed after TR joined the EPC, not yet granted (or granted within the validation period), TR status not stated |
| NOT_APPLICABLE | The country was not bound by the PCT on the international filing date (e.g. Uruguay before 07.01.2025) |
| SOURCE_UNAVAILABLE | The family data could not be retrieved (never a negative conclusion) |
| INSUFFICIENT_DATA_COVERAGE | Country not in the registry, or no PCT / priority data |

## Dates

- Deadlines: registry time limits from the earliest priority (PCT Art. 22).
- Potential end: international filing date + 20 years (exact) for PCT routes; for a Paris filing the
  filing date is not known, so the **latest possible** end (end of the priority year + 20 years) is
  shown and labelled.
- An EP grant never reopens a closed PCT route (only Türkiye's validation uses the EP grant).

## Not modelled yet

Paris filings that are not EP/PCT-based (national first filings without EPO data), continuation /
CIP routes in the US, office holidays, restoration of priority (Rule 26bis.3) for PCT filings made
after the priority year.
