# TASK: Wire local dev to the persistent compose database

## Cenário actual

`infra/docker-compose.yml` already defines a persistent PostGIS instance with a
named volume (`postgis-data`), and `.env.example` already documents a
`DATABASE_URL` matching its credentials (`postgresql://lastro:lastro@localhost:5432/lastro`).
But nothing wires them together:

- No package in the monorepo defines a `"dev"` script — root `package.json`'s
  `"dev": "turbo run dev"` is a no-op today, since Turbo finds nothing to run
  in `apps/api` or `apps/worker`.
- Nothing loads `.env`/`.env.example` — no `dotenv`, no
  `ConfigModule.forRoot({ envFilePath })`, and there is no `.env` file at all.
  `packages/config/src/env.ts` (`parseEnv`) reads `process.env` directly.
- The only thing that "just works" without manual env exporting is
  `pnpm test` (vitest), which is intentionally testcontainers-backed
  (`packages/db/src/testing/postgis.ts`) — a fresh, disposable PostGIS
  container per spec-file worker, migrated from scratch every run. That's
  correct and required (no mocking the DB, AC-5.10), not a bug.

The reported symptom ("it creates a whole new db every time") is someone
running the test path and expecting persistent dev-DB behaviour from it.
There is no actual dev-DB path to use instead.

## Mudanças planeadas

- **`.env`** (new, gitignored, not committed) — copied from `.env.example` as
  the actual local dev values. No code change; local machine state only.
- **root `package.json`** — add `dotenv-cli` as a devDependency (single
  canonical tool for loading `.env` into a script's env, per §2 — no
  hand-rolled env parsing in scripts).
- **`apps/api/package.json`** — add `"dev": "dotenv -e ../../.env -- nest start --watch"`.
- **`apps/worker/package.json`** — same `"dev"` script, worker's own entrypoint.
- **No change to `packages/db/src/testing/postgis.ts` or any `*.spec.ts`** —
  the testcontainers path stays exactly as-is; it is the correct, required
  behaviour for tests and is out of scope here.
- **No change to `packages/db/drizzle.config.ts`** — it already falls back to
  the compose-matching URL when `DATABASE_URL` is unset, so
  `pnpm --filter @lastro/db migrate` works against the persistent DB without
  needing `.env` sourced first.

Alternative considered and rejected: making Nest's `ConfigModule` load `.env`
directly (`envFilePath: '.env'`) instead of `dotenv-cli`. Rejected because
`packages/config`'s Zod schema is the single source of truth for env parsing
(`parseEnv(process.env)`); adding a second env-loading mechanism inside Nest
itself would duplicate that responsibility. `dotenv-cli` injects into
`process.env` before Nest ever starts, so `parseEnv` doesn't change at all.

## Porquê

Local development currently has no working path to a real, persistent
database — a developer either exports `DATABASE_URL` by hand every session or
ends up running the test suite (which correctly recreates the DB every time)
and mistakes that for "the app." This blocks any manual/API-level testing of
work in progress (e.g. the OrgModule/PropertyModule/PlotModule/PlotGeometryModule
endpoints already implemented) without a durable place to see accumulated
data across restarts.

## Ficheiros afectados

| File | Change type | Notes |
|------|-------------|-------|
| `.env` | new (untracked, gitignored) | local dev values, copied from `.env.example` |
| `package.json` | edit | add `dotenv-cli` devDependency |
| `apps/api/package.json` | edit | add `dev` script |
| `apps/worker/package.json` | edit | add `dev` script |
| `pnpm-lock.yaml` | edit | lockfile update from new devDependency |
