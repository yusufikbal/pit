# PIT Search Engine v2 — data audit (baseline)

Audit date: 15.12.2026. Reproduced against the live site (pitdata.vercel.app, library
"Patent Kütüphanesi - 08.12.2026.xlsx", 502 records) and the repository at commit `affd70b`.

Severity: **Critical** = wrong legal conclusion shown as fact · **High** = wrong or missing
result likely to mislead · **Medium** = inconsistent or unclear · **Low** = cosmetic.

## Stack and architecture (as found)

- Next.js 15 App Router, React 19, TypeScript, Tailwind 4, Vitest. Deployed on Vercel from `main`.
- No database. Private Vercel Blob store for uploads (library Excel → JSON, MRI exports, Health
  Canada Patent Register, molecule-finder results, library check report, mail settings).
- External sources: EPO OPS (families + INPADOC legal events, register, claims full text, images),
  openFDA Orange Book, Health Canada (RID, CSP, Patent Register zip), EMA medicines report and
  orphan designations report, uploaded HMA MRI exports.
- Business logic for PIT Drug lives in `src/lib/library/entry.ts` (generic entry), `check.ts`
  (library check), `moleculeFinder.ts` / `moleculeService.ts` (molecule patent), and
  `src/lib/latin/buildLatin.ts` (national members, status, term) — the latter is shared with PIT
  Latin / Canada / US and Global Patent Search.
- Auth: signed session cookie (middleware); currently in temporary public read-only mode.

## Confirmed issues

| # | Severity | Module | File · function | Root cause | Example | Correction |
|---|---|---|---|---|---|---|
| 1 | Critical | PIT Drug · molecule patent | `moleculeService.ts` · `findMoleculePatent`; `moleculeFinder.ts` · `scoreCandidate` | A matching **year** of the term with the library's EU date scored as evidence; a "low" match was still shown as "identified". Candidates came only from the families of the first 4 Orange Book substance patents; failed family look-ups were swallowed (`catch {}`), so the real molecule family never entered the pool. | Semaglutide - Injection → EP3730127 (claim 1: "A solid composition comprising semaglutide and a salt of SNAC" — oral formulation), only candidate, "same year as library EU date". | Year / date fits are discovery signals only. A molecule patent needs a compound claim (EPO full text) or the library's own statement. Family look-up failures are reported; candidates from every substance patent of the matching dosage form. |
| 1b | High | Claim classifier | `patentType.ts` · `claimType` | Peptide wording ("A GLP-1 analog … acylated …") not recognised as a compound claim. | EP1863839B1 (acylated GLP-1 compounds, WO2006097537 family) read as "other". | Analog / analogue / derivative / peptide / conjugate claims read as compound. |
| 2 | Critical | PIT Drug · US | `entry.ts` · `genericEntry` (US block) | US molecule = the **latest-expiring** Orange Book patent with the drug-substance flag, across **all** products with the ingredient (tablets included). | Semaglutide Injection: US10278923 (oral dosing, Rybelsus / oral Wegovy listing, 2034). | Orange Book products filtered by the record's dosage form / route; the US molecule patent is the listed patent in the verified molecule family, else a labelled candidate (not a date). |
| 3 | High | Family tables (all modules) | `buildLatin.ts` · `buildLatinResult` (`termEnd`) | US term = **own** filing date + 20 years. Continuations / national stages run from the earliest non-provisional (PCT / parent) filing. | US10888605: family 28.01.2040 vs Orange Book 24.08.2038. | US term reference = earliest PCT filing date in the member's priority claims, labelled as an estimate (PTA, terminal disclaimers not known); Orange Book value preferred, differences shown. |
| 4 | Medium | Library | `parse.ts` · record build | Same EP written on two note lines became two patents. | EP4054620 twice in Semaglutide - Injection. | Patents merged per EP number; every original note line and subject kept. |
| 5 | Critical | PIT Drug · Türkiye | `entry.ts` · `libraryOthers` | Patents with TR status "not stated" counted as restrictive in Türkiye (worst case). | TR worst case 17.02.2041 from EP4106724 (TR status not stated). | Only TR-validated patents are confirmed; "may be validated" is a scenario; "not stated" is unresolved, never a date. |
| 6 | High | PIT Drug · US | `buildLatin.ts` term; `entry.ts` · `familyOthers` | Pending US continuation filed 10.07.2026 given term 2046 (own filing date + 20); pending applications mixed into the worst case. | US pending member of EP4106724 family → 10.07.2046. | Term from the earliest PCT filing (see #3); pending applications are a separate layer. |
| 7 | Critical | PIT Drug · Latin America | discovery chain (#1) | Not a numbering or filtering problem: EPO family data contains BR PI0607762 (granted 07.05.2019, filed 20.03.2006). The molecule family was never identified (#1), so its national members were never looked up. | Brazil: "Molecule patent not identified". | Fix #1; expired molecule patents stay listed. |
| 8 | High | Family relations (all modules) | `buildLatin.ts` · `relationOf` | "Same filing date + one shared priority" made members of a **different PCT application** filed the same day "direct". | BR112022013746 (PCT/EP2021/053805) shown as direct counterpart of EP4106724 (PCT/EP2021/053809). | When both have a PCT, only the same PCT makes them direct; others are related (no transfer of restriction). |
| 9 | High | Legal status | `entry.ts` · `PENDING` | Status "undetermined" counted as pending in the worst case. | BR112022013746: "Status not determined" (table) vs "pending application" (worst case). | Undetermined stays unknown → unresolved layer. |
| 10 | Medium | MRI / Health Canada | `mri/model.ts` · `toIsoDate`; `canada/patentRegister.ts` · `hcDate` | Slash dates always read as day/month; US-style exports gave "2026-20-03" → displayed "03.20.2026". No calendar validation. | MRI dates shown as 03.20.2026 next to 20.03.2026. | One shared calendar parser: validates, infers day/month order per column, rejects impossible dates. |
| 11 | High | Regulatory (EU) | `entry.ts` EU block; Sources page | Orphan market exclusivity **replaced** data protection (8 y) in the EU row; market protection not shown. | Orphan medicines: "data protection" = authorisation + 10 y. | Data protection (8 y), market protection (10 y, + 1 y possible) and orphan market exclusivity shown separately. |
| 12 | Medium | Library check | `check.ts` · `near` | Dates within 45 days counted as equal. | A 30-day difference not reported. | Exact comparison; every difference shown (1 day included). |
| 13 | Medium | Canada | `canada/fetch.ts`, PIT Drug | Fallback copies used after a failed download, freshness not shown beside the result. | Canada data protection from an older copy. | Copy date and "live source unavailable" shown with the result. |
| 14 | High | Product identity | `us/orangeBook.ts`, `entry.ts` | Orange Book matched by ingredient only: tablet products (Rybelsus, oral Wegovy) and their oral patents included for the injection. | Semaglutide - Injection lists oral dosing / SNAC patents. | Products filtered by the record's dosage form (Injection → injectable routes, Tablet → oral). |

| 15 | High | Family terms (all modules) | `buildLatin.ts` · term | Found after deployment on the live data: national phase records give the **national entry date** as filing date; terms ran from it. | MX 2022009844 / CO 2022011728 (PCT/EP2021/053809, filed 17.02.2021) → 2042 instead of 17.02.2041. | Term from the international filing date when the application claims an earlier PCT (PCT Art. 11(3)), every country. |
| 16 | Low | PIT Drug | `DrugMode.tsx` · `EntryDate` | "None on record" vs "Ended" decided from the reason text. | TR worst case "None on record" although protection had ended. | Explicit flag. |

## Shared architectural causes

1. **Date fits used as identity** (molecule patent, library check tolerance).
2. **Unknown treated as a value** (TR "not stated", "undetermined", failed family look-ups).
3. **Ingredient-level matching** where the product (dosage form) matters.
4. **One term formula** (filing + 20 y) for every country and application type.
5. **Extended family treated as direct** for restriction.

## Out of scope of this baseline (tracked in PIT_V2_PROGRESS.md)

National registers (INPI, TÜRKPATENT, USPTO PTA/PTE), WIPO PATENTSCOPE national phase data,
the jurisdiction registry, the future filing risk engine and the v2 interface.
