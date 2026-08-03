# EUDR Compliance Platform — Specification

Working title: **Lastro** (placeholder — "lastro" = backing/collateral/ballast; the evidence that backs a claim).

## Status

| Section | File | Status |
|---|---|---|
| 1. Product definition and scope | `01-product-definition-and-scope.md` | Draft |
| 2. Domain model and data dictionary | `02-domain-model-and-data-dictionary.md` | Draft |
| 3. System architecture | `03-system-architecture.md` | Draft — rev 3 (TypeScript / NestJS) |
| 4. Per-stage technical specification | `04-per-stage-technical-specification.md` | Draft — includes §4.0 fixture tiers; §4.6 step 2 (`packages/geo` verdict + mass balance) implemented |
| 5. Data source register | `05-data-source-register.md` | Draft — 4 sources cleared (`mapbiomas_brasil`/`alerta`, `hansen_gfc`, `icmbio_cnuc`); V-23 **fully closed** 2026-08-03 (CNUC CC-BY confirmed at dataset level via CKAN API, package id `44b6dc8a`); V-24 **fully closed** 2026-08-03 (IBAMA Dataset A confirmed: `other-open`, no ShareAlike, daily cadence, schema includes judicial-decision lifting status); V-28 (PRODES/DETER ShareAlike scope) is the remaining top open item — needs legal consult |
| 6. Mobile application specification | `06-mobile-application-specification.md` | Draft — deferred to v1 (D-01); constraints and v1 requirements documented |
| 7. UX and UI specification | `07-ux-ui-specification.md` | Draft — design constraints, verdict display rules, IA, reconciliation UI, copy guidelines |
| 8. QA and validation strategy | `08-qa-and-validation-strategy.md` | Draft — fixture tiers, test pyramid, accuracy benchmarks, regression policy, CI gates |
| 9. Security, audit and reproducibility | `09-security-audit-reproducibility.md` | Draft — threat model, auth/role model, LGPD obligations, audit log, manifest hash schema (AC-5.10), supply-chain hardening |
| 10. Delivery plan | `10-delivery-plan.md` | Draft — Phase 0 (in progress), Phase 1–3 plan; ordering constraints; risk register |
| 11. Go to market | `11-go-to-market.md` | Draft — deadline corrected to Dec 2026 (5 months away); customer segmentation; pricing model; GTM sequence |
| 12. Open questions | `12-open-questions.md` | Draft — 14 open questions with named next actions |
| **90. Deferred register** | `90-deferred-register.md` | **Living — update on every deferral** |

Sections 1–3 fix the entity model and service boundaries that everything downstream inherits.

**All 12 spec sections are now drafted.** Sections 6–12 were completed 2026-08-03 following a verification sprint that resolved V-01 (4 ha threshold confirmed from EUR-Lex consolidated text — also confirmed unchanged by the May/July 2026 simplification package), V-02 (see below for correction), V-23 (CNUC licence confirmed CC-BY at dataset level via CKAN API), and V-19 (CONAB Plataforma Parque Cafeeiro and CECAFÉ Brazilian Coffee Platform confirmed as live free platforms, but neither solves CAR polygon reconciliation — the product wedge holds). V-28 (PRODES/DETER ShareAlike scope) remains the single most valuable unresolved item; it requires a Brazilian IP-law consult, not more desk research.

**V-02 correction (2026-08-03):** An earlier version of this README stated that both EUDR application deadlines had already passed (Dec 2025 / Jun 2026). This was wrong. The correct dates under Regulation (EU) 2025/2650 (OJ 23 December 2025) are **30 December 2026** for large/medium operators and **30 June 2027** for micro/small operators. The deadline is 5 months away, not in the past. The GTM framing is urgency-imminent, not retrospective. All affected sections (§10, §11, deferred register) have been corrected.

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
visible rather than untested.

**`packages/db` is now complete (2026-08-03)**: Drizzle ORM schema for all 27 tables
(app-tenant + ref), 3-migration stack (Drizzle-generated + 2 hand-written PostGIS DDL),
testcontainers harness that boots real PostGIS 3.4.3 for tests, and confirmed empirical
closures of V-08 (EPSG:4674→4326 is a null transform in PROJ 7.2.1) and V-09 (ESRI:102033
inserted by migration 0001, area divergence vs geodesic < 0.01%). The D-31 GDAL-in-PostGIS
clarification is also now documented: `PostGIS_Full_Version()` does not expose GDAL.

**`packages/geo` is now implemented (2026-08-03)**: the ordered, versioned verdict
engine and pure custody DAG/mass-balance allocator cover AC-4.5 through AC-4.7 and
the validation primitives required by AC-4.8 and AC-4.9 with 35 unit/property
tests. Allocation uses decimal strings and shipment-equivalent kg, blocks cycles,
conservation failures, and untraceable consumed lots, and meets the §3.10 coverage
floor (100% lines/functions, 90.51% branches). `packages/core` now imports the
canonical verdict union instead of maintaining a divergent local type. Dossier
blocking and insert-time cycle rejection remain Stage 4b integration work (D-32).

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
