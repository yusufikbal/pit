# Jurisdiction registry

File: `src/lib/jurisdictions/registry.ts` · version **2026-12-15** · tests: `src/lib/jurisdictions/__tests__/registry.test.ts`.

The only place where country rules live. Engines (`futureRisk.ts`, the generic entry) read it; adding
a country = adding one entry.

## Sources (retrieved 15.12.2026)

| Field | Source |
|---|---|
| `nationalPhaseMonths`, `lateEntryMonths` | WIPO · Time limits for entering the national/regional phase (PCT Chapter I) — https://www.wipo.int/pct/en/texts/time_limits.html |
| `pctSince` | WIPO · PCT Contracting States — https://www.wipo.int/pct/en/pct_contracting_states.html |
| `reinstatement`, `priorityRestoration` | WIPO · PCT reservations and incompatibilities (Rule 49.6(f), 49ter.2(h)) — https://www.wipo.int/pct/en/texts/reservations/res_incomp.html |
| `parisSince` | WIPO Lex · Paris Convention contracting parties (in force) |
| `term` | TRIPS Art. 33 (20 years from filing); PCT Art. 11(3) for national phases |

## Countries

| Code | PCT since | National phase | Late entry | Rule 49.6 | Priority restoration (49ter.2) | Paris since |
|---|---|---|---|---|---|---|
| TR | 01.01.1996 | 30 | 33 (fee) | applies | applies | 10.10.1925 |
| US | 24.01.1978 | 30 | — | applies | applies | 30.05.1887 |
| CA | 02.01.1990 | 30 | 42 (fee + 154(3) requirements) | national remedy | not applied | 01.09.1923 |
| AR | not PCT | — | — | — | — | 10.02.1967 |
| BO | not PCT | — | — | — | — | 04.11.1993 |
| BR | 09.04.1978 | 30 | — | applies | not applied | 07.07.1884 |
| CL | 02.06.2009 | 30 | — | applies | applies | 14.06.1991 |
| CO | 28.02.2001 | 31 | — | applies | not applied | 03.09.1996 |
| CR | 03.08.1999 | 31 | — | applies | applies | 31.10.1995 |
| CU | 16.07.1996 | 30 | — | applies | not applied | 17.11.1904 |
| DO | 28.05.2007 | 30 | — | applies | applies | 11.07.1890 |
| EC | 07.05.2001 | 31 | — | applies | applies | 22.06.1999 |
| GT | 14.10.2006 | 30 | — | applies | applies | 18.08.1998 |
| HN | 20.06.2006 | 30 | — | applies | applies | 04.02.1994 |
| MX | 01.01.1995 | 30 | — | **not applied** (49.6(f)) | applies | 07.09.1903 |
| NI | 06.03.2003 | 30 | — | applies | applies | 03.07.1996 |
| PA | 07.09.2012 | 30 | — | applies | applies | 19.10.1996 |
| PE | 06.06.2009 | 30 | — | applies | applies | 11.04.1995 |
| PY | not PCT | — | — | — | — | 28.05.1994 |
| SV | 17.08.2006 | 30 | — | applies | applies | 19.02.1994 |
| UY | **07.01.2025** | 30 | — | applies | applies | 18.03.1967 |
| VE | not PCT | — | — | — | — | 12.09.1995 |

"applies" = no incompatibility notified to WIPO; the office's own criteria (unintentional / due care)
still decide.

## Unverified in this version

- TR EPC accession date (01.11.2000) and the 3-month validation period: not retrieved from EPO /
  TÜRKPATENT in this session — marked in `unverified`.
- Mexico's 2020 supplementary certificate: listed, not modelled.
- Office holidays and weekend extensions of time limits (PCT Rule 80.5) are not applied: deadlines
  are calendar dates.
- Historical rule versions: only PCT membership dates are historical; time limits are the current ones.
