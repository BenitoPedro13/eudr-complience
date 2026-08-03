# EUDR Compliance Platform (working title: Lastro)

Specification-stage project. **No code exists yet** — everything so far is spec writing in `docs/`.

A supplier-side evidence system for Brazilian cooperatives and exporters: ingests existing CAR polygons in bulk, reconciles them against production plots, overlays them against published deforestation and legality layers, and emits a per-shipment evidence pack the EU buyer attaches to their Due Diligence Statement.

## Start here

1. The `session-handoff` memory — full continuity record: decisions, conflicts resolved, and where to resume. It lives in the memory directory indexed by `MEMORY.md`, not in this repo.
2. `docs/00-README.md` — status table for all 12 sections and the decided stack.
3. `docs/90-deferred-register.md` — **living document**. Everything postponed lives here.

Sections 1–4 are drafted. **Section 5, the data source register, is next** — it discharges C-06 and V-04 and populates `data_source.commercial_use_ok`, which invariant I11 gates all dossier generation on. Every source is currently `NULL`, so no dossier can legitimately be produced until it's written.

## How to write in this repo

- **Never invent an API, endpoint, licence term or dataset property.** Write `[VERIFY: what to check and where]` inline instead. Nothing with legal consequence may rest on an unverified claim.
- **Nothing is deferred silently.** Every postponement goes in `docs/90-deferred-register.md` — `C-xx` compliance obligations with hard deadlines, `V-xx` unverified claims ranked by consequence, `D-xx` deliberate debt with triggers.
- **Challenge the premise**, including the brief's. Four such challenges in section 1 changed scope.
- Be specific to the point of discomfort: named libraries and versions, function signatures, numeric thresholds. No acceptance criterion may use "works", "correct", "accurate" or "performant".
- Prefer boring proven technology. Cut ruthlessly. Separate legally required from commercially desirable.
- English prose, Portuguese UI copy examples. CRS always stated explicitly. BRL, hectares, kg, UTC.

## Stack (decided — see `docs/03-system-architecture.md` §3.2)

All-TypeScript pnpm + Turborepo monorepo. **NestJS** + Fastify (`apps/api`), NestJS standalone context + `graphile-worker` (`apps/worker`), `ts-rest` + Zod contracts, Next.js 15 App Router, PostgreSQL 16 + PostGIS 3.4 with Drizzle as sole schema owner, Cloudflare R2. Heavy lifting runs in PostGIS and GDAL (C++), never in application code.

Do not reopen the Python or Go question without hitting a documented trigger in §3.7.

## Tests

Tests are a first-class requirement, not a phase. Vitest + testcontainers against **real PostGIS** running the real migration history; `fast-check` for properties; golden fixtures. **Mocking the database is banned in `packages/core` and `packages/db`** — that rule demands more real testing, not less.

Every acceptance criterion is written as a measurable threshold naming its fixture tier, so it can be written as a failing test before implementation. The governing worry: the worst bug in this system is a plausible wrong answer.

## Two things that must not break

- **AC-5.10** — replaying an archived analysis run from its pinned dataset versions reproduces an identical manifest hash. This is the 2029 audit, executed in CI today.
- **AC-3.5** — no false auto-accept. Never silently attach the wrong farm to a shipment.
