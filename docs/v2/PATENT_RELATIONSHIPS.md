# Patent relationships

Function: `relationOf` in `src/lib/latin/buildLatin.ts` · tests: `src/lib/latin/__tests__/relations.test.ts`.

| Relation | Rule | Used for restriction? |
|---|---|---|
| Direct | National / regional phase of the **same PCT application** as the EP; or exactly the same priority set; or, when neither is a PCT phase, same filing date and a shared priority | Yes (its own status decides the layer: granted = confirmed, pending = pending scenario, unknown = unresolved) |
| Related | Any other member of the INPADOC (extended) family — another PCT application, a different priority set, a later invention | No — listed as unresolved ("claims not compared") |

Two PCT applications filed the same day from the same first priority are **different inventions**
(case 8: PCT/EP2021/053809 vs PCT/EP2021/053805).

Publication stages (A1/A2/B1 …) of one application are grouped by application number. Divisionals and
continuations are separate applications (their own row) and keep the parent's term reference where
the data shows it (PCT priority).

Not modelled yet: explicit DIVISIONAL_OF / CONTINUATION_OF links (OPS family data does not carry
them reliably; the EPO register does for EP divisionals).
