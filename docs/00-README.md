# EUDR Compliance Platform — Specification

Working title: **Lastro** (placeholder — "lastro" = backing/collateral/ballast; the evidence that backs a claim).

## Status

| Section | File | Status |
|---|---|---|
| 1. Product definition and scope | `01-product-definition-and-scope.md` | Draft |
| 2. Domain model and data dictionary | `02-domain-model-and-data-dictionary.md` | Draft |
| 3. System architecture | `03-system-architecture.md` | Draft — rev 3 (TypeScript / NestJS) |
| 4. Per-stage technical specification | `04-per-stage-technical-specification.md` | Draft — includes §4.0 fixture tiers |
| 5. Data source register | `05-data-source-register.md` | Draft — 3 sources cleared (`mapbiomas_brasil`/`alerta`, `hansen_gfc`), `icmbio_cnuc` licence conflict is the top open item |
| 6. Mobile application specification | — | Blocked |
| 7. UX and UI specification | — | Blocked |
| 8. QA and validation strategy | — | Blocked |
| 9. Security, audit and reproducibility | — | Blocked |
| 10. Delivery plan | — | Blocked |
| 11. Go to market | — | Blocked |
| 12. Open questions | — | Blocked |
| **90. Deferred register** | `90-deferred-register.md` | **Living — update on every deferral** |

Sections 1–3 fix the entity model and service boundaries that everything downstream inherits.

**Code scaffolding has started** (`docs/tasks/TASK-week1-scaffold.md`): the pnpm/Turborepo
monorepo skeleton exists, and all three week-1 spikes named in §4.6 and the deferred register
are **proven, not just spiked** — D-06 (GDAL/tippecanoe in the worker's real deploy image),
D-18 (Vitest + Nest decorator metadata), and D-19 (`ts-rest`/`@ts-rest/nest` + Nest 11) all
have working code and passing tests/builds, including real `docker build`/`docker run`
verification for `apps/api` and `apps/worker`. See `docs/90-deferred-register.md` for the
resolved entries and the new findings (D-26 through D-28) they surfaced.

A **post-scaffold hardening pass** has since run (`docs/tasks/TASK-reproducible-toolchain.md`,
`TASK-config-consolidation.md`, `TASK-runtime-and-ci-hardening.md`), fixing four things that
would have silently undermined AC-5.10 or C-02 later: the geometry toolchain is now fully
pinned and captured as data (D-29, D-31); Turbo's cache declares its environment inputs, so a
cached task can no longer replay across a changed environment; configuration is Zod-validated
at boot with `.env.example` alongside it; and CI now rebuilds both deploy images, runs a real
PostGIS service, and carries a deliberately-failing AC-5.10 replay job so the invariant is
visible rather than untested. `packages/db` and `packages/core` exist as empty shells purely so
§3.9's dependency rules are enforceable before anything can violate them.

`90-deferred-register.md` is the single place where anything postponed is written down: compliance obligations v0 does not meet (`C-xx`, hard deadlines), factual claims still unverified (`V-xx`), and technical debt taken deliberately (`D-xx`, triggers not deadlines). Nothing gets deferred silently. Three items must be resolved before much else is worth building — see "Ordering rules" at the foot of that file.

## Stack (decided)

All-TypeScript pnpm + Turborepo monorepo.

| Layer | Choice |
|---|---|
| Backend | **NestJS** + Fastify, `apps/api` |
| Workers | NestJS standalone context + `graphile-worker`, `apps/worker` |
| Contract | `ts-rest` + Zod in `packages/contracts` — typed end to end, no codegen |
| Frontend | Next.js App Router (always latest stable — CLAUDE.md §2.0), shadcn/ui, MapLibre GL + PMTiles |
| Data | PostgreSQL 16 + PostGIS 3.4, Drizzle in `packages/db` (single schema owner) |
| Heavy lifting | PostGIS (C++) and GDAL/tippecanoe CLI — not application code |
| Objects | Cloudflare R2 |
| Tests | Vitest + testcontainers against **real PostGIS**, `fast-check`, golden fixtures |

Rationale, rejected alternatives, and the trigger for ever adding Go are in `03-system-architecture.md` §3.2 and §3.7.

## Conventions used in these documents

- `[VERIFY: …]` — a factual claim I could not confirm from first principles. Treat every one of these as a to-do. Do not build on an unverified claim that has legal consequence.
- **Challenge** blocks — places where the brief's assumption appears to be wrong. Four of them in section 1 are material enough to change scope.
- CRS is always stated explicitly. Any geometry without a stated CRS in this spec is a bug in the spec.
- Money in BRL. Areas in hectares. Volumes in kilograms. Timestamps in UTC, `timestamptz`.

## The one-line summary of the recommendation

Build a **supplier-side evidence system for Brazilian cooperatives and exporters** that ingests existing CAR polygons in bulk, reconciles them against production plots, overlays them against already-published deforestation and legality layers, and emits a per-shipment evidence pack their EU buyer can attach to a Due Diligence Statement.

Do not build custom satellite change detection in v0. Do not build the mobile app in v0. Both are section-1 arguments, not throwaway remarks.
