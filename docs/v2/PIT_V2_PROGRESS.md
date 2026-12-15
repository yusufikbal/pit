# PIT Search Engine v2 — progress

Last update: 15.12.2026. Work branch `claude/pit-v2`; each verified step is fast-forwarded to `main`
(production, Vercel) with the owner's authorisation of 15.12.2026.

## Current phase

Phase 2 (data integrity) — done for the 14 reported cases. Next: Phase 3–5 (discovery, jurisdiction
registry, legal / regulatory engine, future filing risks), then Phase 6 (v2 interface).

## Completed (implemented, tested, deployed)

| Case | What changed | Main files |
|---|---|---|
| 1, 1b | Molecule patent needs a compound claim (all independent claims read, cached as text); date / year fits only rank candidates; peptide "analog … acylated" claims read as compound; same-term divisionals named, not a reason for review | `library/moleculeService.ts`, `moleculeFinder.ts`, `patentType.ts`, `patentTypeService.ts` |
| 2 | US molecule patent = Orange Book listing in the verified molecule family; substance flag alone = candidate for review | `library/entry.ts` (US block) |
| 3, 6 | US term from the earliest PCT filing claimed (labelled estimate); Orange Book conflicts flagged in PIT US / Latin view; pending layer separate | `latin/buildLatin.ts` (`termReference`), `LatinMode.tsx`, `DrugMode.tsx` |
| 4 | Duplicate patent mentions merged, all note lines kept (`lines`) | `library/parse.ts` (`mergeDuplicatePatents`), `store.ts` |
| 5 | TR: only validated = confirmed; "may be validated" = pending scenario; "not stated" = unresolved | `library/entry.ts` (`libraryOthers`) |
| 7 | Root cause = #1 (molecule family never seeded). Live check: finder now returns EP1863839 for Semaglutide - Injection; BR PI0607762 (granted, term 20.03.2026) is in that family | via #1 |
| 8 | Different PCT applications are related, never direct (even same day / same priority) | `latin/buildLatin.ts` (`relationOf`) |
| 9 | "Status not determined" stays unknown (unresolved), not pending | `library/entry.ts` (`PENDING`, `layerOf`) |
| 10 | One calendar date parser, day / month order inferred per column, invalid dates shown as invalid | `dates.ts`, `mri/model.ts`, `canada/patentRegister.ts` |
| 11 | EU data protection (8 y), market protection (10 y) and orphan market exclusivity separate; Sources text corrected; library check compares orphan only for values marked orphan | `library/entry.ts`, `check.ts`, `sources/page.tsx` |
| 12 | Library check compares dates exactly (1 day reported) | `library/check.ts` |
| 13 | Health Canada copy date shown beside the value; "not in the copy" = unknown, not "none" | `library/entry.ts`, `DrugMode.tsx` |
| 14 | Orange Book products filtered by the record's dosage form (route group) | `library/productForm.ts`, `entry.ts`, `moleculeService.ts`, `DrugMode.tsx` |
| 15 | PCT national phase term from the international filing date (all countries), found on live data | `latin/buildLatin.ts` (`termReference`) |
| — | Scenario layers: worst case = confirmed rights; pending applications, future entry (open PCT national phase) and unresolved rights shown separately; no "Now" conclusion | `library/entry.ts` (`decide`), `DrugMode.tsx` (`EstimateTable`, `EntryDate`) |

Tests: 384 passing (`npx vitest run`), production build OK. See REGRESSION_TEST_RESULTS.md.

## Outstanding (not done — do not report as done)

1. **Jurisdiction registry** (versioned country rules: PCT/EPC membership dates, national phase
   deadlines incl. Brazil / Nicaragua 30 months + Rule 49.6 reinstatement, term rules, SPC/CSP).
   Today: hard-coded 30-month deadline and NON_PCT set in `entry.ts`; country lists in `latin/regions`.
2. **Future filing risk engine** with the research states of the brief (§17–18).
3. **Canonical patent model / identity service** (application ↔ publications, BR PI formats,
   divisional / continuation links) shared by all modules; today `buildLatin` groups by application
   number only.
4. **National discovery paths** (INPI, TÜRKPATENT, USPTO PTA/PTE, WIPO PATENTSCOPE national phase):
   no authorised API wired; needs access decisions.
5. **SPC records per country** (certificate, product, MA, status) instead of INPADOC grant flags.
6. **Research coverage indicator** per country (§31) and evidence drawer (§30).
7. **v2 interface** (§23–30): homepage, grouped autocomplete, product page with Overview /
   Patents / Future Risks, consolidated patent table, Excel export of the canonical results.
8. **Admin data-quality screen** (§37), monitoring (§36: needs a scheduler — Vercel Cron was
   removed at the owner's request for e-mail; monitoring would need a new decision).
9. Docs still to write: DATA_MODEL, GLOBAL_PATENT_DISCOVERY, PATENT_RELATIONSHIPS,
   JURISDICTION_REGISTRY, COUNTRY_COVERAGE, REGULATORY_RULES, FUTURE_RISK_ENGINE, DATA_SOURCES.

## Confirmed unresolved problems

- The live library check report (Uploads) was run before these fixes: it must be run again.
- EP4106724 (case 5): whether a Turkish validation exists or is still possible is not determined —
  shown as unresolved, needs the EP grant status and TÜRKPATENT data.
- US terms are estimates (parent chains, PTA, PTE, terminal disclaimers not available).
- EU "+1 year" market protection for a new indication is not verified.

## Live verification (15.12.2026, production)

- `/api/molecule-patent` Semaglutide - Injection and - Tablet → EP1863839, VERIFIED (claims the
  compound; EU date within the SPC period); divisional EP2322546 named.
- Semaglutide - Injection page: US molecule 05.12.2031 (US8129343, in the molecule family); US
  confirmed worst case from an injection listing (US11318191), oral patents gone; Brazil:
  BR112022013795 pending scenario, BR112022013746 unresolved (other PCT).

## Next actions

1. Re-run Library check; review Semaglutide - Injection / Tablet pages on production.
2. Jurisdiction registry (data file + types + tests) and replace the hard-coded 30-month / NON_PCT logic.
3. Future risk engine on top of the registry; then the v2 product page (Overview / Patents / Future Risks).

## Rollback

Every step is one commit on `main`. To roll back a step: `git revert <commit>` and push (Vercel
redeploys). No stored data was migrated: the library, MRI and register files in Blob are unchanged;
new caches use new keys (`patent-claims-v3`, `molecule-patents-v3.json`), old keys are simply unused.
