# Automation architecture

| Layer | Where | Schedule | What |
| --- | --- | --- | --- |
| On demand | Next.js API routes on Vercel | each search | EPO OPS, openFDA, DPD, INVIMA CUM, USPTO; results cached (`persistent()`, 12 h – 7 days) |
| Stored copies | Vercel Blob | refreshed when older than 3 days (TİTCK), 7 days (ANVISA) | large official files parsed once, copy kept; the copy is used when the source fails |
| Health | Vercel cron `/api/cron/source-health` | daily 05:17 UTC | real check of every source, snapshot with last success |
| Official PDF lists | GitHub Actions `.github/workflows/official-lists.yml` | weekly (Mon 06:23 UTC) + manual | finds the newest INVIMA edition on its page, probes SRS addresses; checksum; parse; diff; commit → Vercel redeploys |
| INPI gazette | GitHub Actions `.github/workflows/inpi-gazette.yml` | Tue and Thu 11:41 UTC + manual | reads the new issues of Brazil's patent gazette and ANVISA's registration file into the data branch `inpi-data`; the site reads that branch file by file (copy in the store), no redeploy |

## Why this split

* Vercel Hobby: one daily cron, functions up to 60 s. PDF parsing needs `pdftotext` (poppler), not
  available in Vercel functions; GitHub Actions has it, is free for this use and keeps every edition
  in git history (data versioning and audit trail).
* No paid service was added. Supabase / PostgreSQL were not needed: versioned data lives in git
  (lists), Blob (copies, health snapshots) and the library store.

## Safety

* A failed run keeps the previous copy (no deletion of verified data).
* A parse with fewer than 10 rows is refused (layout change) and reported in the job log.
* Checksums avoid re-parsing unchanged files; the change log (`protectedListsChanges.json`) records
  added / removed / changed entries per edition and is shown on the Patent library page.

## Not built yet

Persistent job queue with retries for "missing data" tasks, per-field evidence store with history,
Import Center for uploaded official files (PATMED, SFDA). See IMPLEMENTATION_STATUS.md.
