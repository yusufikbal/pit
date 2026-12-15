# Regression test results (15.12.2026)

`npx vitest run` → 405 tests passing, 0 failing. `next build` → compiled.

## Reported cases (fixtures modelled on the live data of 15.12.2026)

| Case | Test file · test | Result |
|---|---|---|
| 1 | `library/__tests__/moleculeService.test.ts` · injection → EP1863839, never EP3730127 | pass |
| 1 | same · a year match alone never makes a molecule patent | pass |
| 1b | `library/__tests__/patentType.test.ts` · acylated GLP-1 analog = compound; oral SNAC compositions = formulation | pass |
| 2 | `library/__tests__/entry.test.ts` · US molecule only via the molecule family; flagged-only = review | pass |
| 3, 6 | `latin/__tests__/relations.test.ts` · US continuation term from earliest PCT (2041, not 2046) | pass |
| 4 | `library/__tests__/library.test.ts` · duplicate EP merged, both lines kept | pass |
| 5 | `entry.test.ts` · TR "not stated" unresolved, "may be validated" pending | pass |
| 6 | `entry.test.ts` · pending application separate from the confirmed worst case | pass |
| 7 | via case 1 (molecule family seeded); live check: finder returns EP1863839 | pass (live, 15.12.2026) |
| 8 | `relations.test.ts` · BR112022013746 (other PCT) related; BR112022013795 direct | pass |
| 8 | `entry.test.ts` · related member not a restriction | pass |
| 9 | `entry.test.ts` · undetermined → unresolved, not pending | pass |
| 10 | `src/lib/__tests__/dates.test.ts` · 03/20/2026 read correctly, 2026-20-03 rejected | pass |
| 11 | `entry.test.ts` · orphan exclusivity separate, data protection 8 y kept; `check.test.ts` | pass |
| 12 | `check.test.ts` · one-day difference reported | pass |
| 13 | `entry.test.ts` · copy date shown; not listed in a copy = unknown | pass |
| 14 | `entry.test.ts` · injection ignores tablet products; `moleculeService.test.ts` · tablet families not searched | pass |
| 15 | `relations.test.ts` · MX national phase term from the PCT filing date (2041, not 2042) | pass |
| 17 | `moleculeService.test.ts` · failed family look-up → search incomplete, not "no patent" | pass |

## Brief §39 tests now covered

| Test | File | Result |
|---|---|---|
| 22 Paris priority window (AR, non-PCT) | `jurisdictions/__tests__/futureRisk.test.ts` | pass |
| 23 open PCT national phase = future risk | same | pass |
| 24 later EP grant does not reopen a PCT route | same | pass |
| 25 closed window ≠ no national filing | same (MX) | pass |
| 26 reinstatement is conditional, not an extension | same (BR), `registry.test.ts` | pass |
| 27 no PCT scenario before membership (UY 2025) | same, `registry.test.ts` | pass |
| 28 TR EP validation judged independently | same | pass |
| 17 API failure → source unavailable | same | pass |
| BR historical numbers | `src/lib/__tests__/dates.test.ts` | pass |

## Not yet covered

Divisional terms (29), cross-module canonical consistency (30), Excel export parity (31), coverage
indicator (32) — depend on the canonical model and the v2 interface (not built yet).
Representative product fixtures (Empagliflozin, Ruxolitinib, Umeclidinium …) are not yet added.
