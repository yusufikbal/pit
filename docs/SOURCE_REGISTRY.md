# Source registry

`src/lib/sources/registry.ts` lists every source (id, country, authority, official URL, data types,
access, authentication, automation level, implementing module, env variables, limitations,
alternatives, and the real request used to check it).

* `src/lib/sources/health.ts` runs the checks (a few in parallel, 30 s timeout each) and stores a
  snapshot in Blob storage (`source-health.json`): latest result, last success, consecutive failures.
  A failed check never deletes the last success.
* `/api/cron/source-health` — daily Vercel cron (needs `CRON_SECRET`).
* `/api/admin/source-health` — GET snapshot, POST run now (signed-in users).
* `/admin/coverage` — Data coverage dashboard: country × data type matrix and per-source status.

A source counts as working only after a successful check against real data. Sources without an
automated check are shown as "not checkable".

## Adding a source

1. Add an entry to `SOURCES` with a `check` (a cheap real GET and what a valid answer contains).
2. Implement the connector in `src/lib/<country>/` (pure parser + `server-only` fetch with cache).
3. Add unit tests for the parser (real samples where possible) and run `/admin/coverage`.

## Connector shape

Connectors follow the same pattern: a pure module (`parse…`, `…For(ingredients, form, list)`,
normalisation) and a fetch module (`get…()` with cache / stored copy and fallback to the last
successful copy). `healthCheck` is the registry check. Incremental sync is used where the source
publishes editions (checksum comparison for the official lists).
