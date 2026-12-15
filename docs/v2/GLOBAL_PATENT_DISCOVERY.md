# Global patent discovery (state on 15.12.2026)

## Paths in use

| Path | What | Where |
|---|---|---|
| A — internal | Uploaded expert library (patents in the notes, the library's molecule statement) | `library/parse.ts`, `entry.ts` (`moleculeInfo`) |
| B — regulatory listings | FDA Orange Book substance patents of the record's dosage form; Health Canada Patent Register medicinal-ingredient patents | `library/moleculeService.ts` |
| C — patent families | EPO OPS INPADOC family of every library EP patent and of each listed US / CA patent (finder seeds); WO / PCT numbers searchable | `regionPatentsService.ts`, `familyService.ts` |
| D — national numbers | National numbers as search seeds (US, CA, BR incl. historical PI / MU forms, MX …) → the EPO family | `patentNumber.ts` (`normalizeAnyNumber`), Global / Latin search |
| E — claims | Independent claims (EPO full text) decide molecule vs formulation / use / process | `patentTypeService.ts`, `patentType.ts` |

Candidates from B and C are verified by E before one becomes the molecule patent. Failed look-ups are
reported (search incomplete), retried once, and not cached.

## Not available (no authorised automated source wired)

INPI Brazil, TÜRKPATENT, IMPI, CIPO full registers, USPTO PTA/PTE, WIPO PATENTSCOPE national phase
data, chemical structure / synonym search (INN → development codes). These need an access decision
(API key, licence, or an official import) — see KNOWN_LIMITATIONS.md.
