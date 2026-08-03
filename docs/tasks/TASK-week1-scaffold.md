# TASK-week1-scaffold — Monorepo bootstrap + the three week-1 spikes

## Cenário actual

No code exists in this repo yet — `docs/` is the entire deliverable so far (sections 1–5
drafted, sections 6–12 blocked). There is no `pnpm-workspace.yaml`, no `apps/`, no
`packages/`, no `infra/`. `docs/03-system-architecture.md` §3.9 fixes the target monorepo
layout and dependency rules; §3.10 fixes the testing approach; `docs/90-deferred-register.md`
records three open items (D-06, D-18, D-19) that §4.6 "Build order" names, verbatim, as
**week-1 spikes, before any domain code is written**:

- **D-06** — GDAL + tippecanoe must run inside the worker's deploy image. Currently
  unverified. Register's own words: "the classic week-6 surprise" if left until ingest work
  starts.
- **D-18** — Vitest + NestJS decorator metadata needs `unplugin-swc`; "well-trodden but not
  free." Documented fallback if it doesn't spike cleanly: Jest + `@swc/jest` for `apps/*` and
  `packages/core`, Vitest elsewhere.
- **D-19** — `ts-rest` version currency and `@ts-rest/nest` compatibility with the current
  Nest major is unverified (`[VERIFY]`-tier per CLAUDE.md §2.0 — framework versions in any
  doc are snapshots, not pins). Documented fallback: `@nestjs/swagger` + `orval` codegen,
  which reintroduces type drift `ts-rest` exists to avoid.

`docs/build-sequencing-pivot` (memory) and §4.6 both agree on the sequence: spikes first,
then `packages/geo` + verdict/mass-balance logic, then `packages/db` + testcontainers, then
fixtures, then geometry pipeline, then ingest, then matching. This task is **only** the first
item — spikes plus the minimum scaffolding needed to run them for real, not the full layout
in §3.9.

## Mudanças planeadas

Scope is deliberately narrow: prove the three risky integration points, in throwaway/minimal
form, inside a real pnpm+Turborepo skeleton — not build out `packages/core`, `packages/db`,
`packages/geo`, `packages/fixtures`, or `apps/web`. Those are separate future task docs per
§4.6 items 2–6.

1. **Repo root** — `pnpm-workspace.yaml` (workspaces: `apps/*`, `packages/*`), `turbo.json`
   with a `test` and `build` task graph, root `package.json`, `packages/config` with shared
   `tsconfig` base (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` per
   §3.9) and a shared `vitest.config` base. Scaffolded via `pnpm create turbo@latest`
   (CLAUDE.md §2.0 — use the official generator, don't hand-roll the monorepo config), then
   adjusted to match §3.9's layout.

2. **`apps/api`** — minimal NestJS + Fastify app, scaffolded with `nest new` /
   `nest g resource` (Nest CLI, per CLAUDE.md §2.1), adapter swapped to Fastify. One trivial
   `ts-rest`-backed health-check route wired through `packages/contracts` — this is the D-19
   spike. If `@ts-rest/nest` doesn't integrate cleanly with the current Nest major, fall back
   to `@nestjs/swagger` + `orval` per the register's documented fallback and record that
   choice in D-19's status, not silently.

3. **`packages/contracts`** — minimal `ts-rest` router + Zod schema for the health-check
   endpoint only. Just enough surface to prove D-19; the real contract surface (auth, orgs,
   producers, plots, matches, tiles, dossiers, share per §3.9) is out of scope here.

4. **`apps/worker`** — minimal NestJS standalone-context app plus `infra/Dockerfile.worker`
   (`node:24` + `gdal-bin` + tippecanoe). A single spike task that shells out to `ogr2ogr
   --version` and confirms tippecanoe is invokable inside the built image — this is the D-06
   spike. Per `docs/03-system-architecture.md` line ~291's `[VERIFY]`, tippecanoe is not in
   Debian bookworm main; if it isn't installable as expected, document the actual source
   (built from source vs. third-party image) in this task doc and in D-06's register entry.

5. **`infra/docker-compose.yml`** — local `postgis` + `minio` services, matching §3.9. Needed
   so `apps/api`/`apps/worker` have something to boot against, even though no schema exists
   yet (that's `packages/db`, task-doc'd separately per build-order item 3).

6. **Testing spike (D-18)** — one Nest module in `apps/api` with one Vitest spec that
   exercises Nest's DI/decorator metadata (e.g. a service injected into a controller,
   asserted via `Test.createTestingModule`). Wire `unplugin-swc` into the Vitest config. If
   decorator metadata doesn't resolve cleanly under Vitest, fall back to Jest + `@swc/jest`
   for `apps/*`/`packages/core` and keep Vitest for everything else, per the register's
   fallback — and update D-18's status either way.

7. **`.github/workflows/`** — a minimal CI workflow that runs `turbo run build test`, so the
   spikes are proven in CI, not just locally, from day one.

**Not in scope for this task doc:** `apps/web`, `packages/core`, `packages/db` (schema +
Drizzle + testcontainers harness), `packages/geo`, `packages/fixtures`. Each gets its own
`TASK-*.md` when its turn comes per §4.6's build order.

**Alternative considered and rejected:** scaffolding the full §3.9 layout in one pass. Rejected
because the three spikes are explicitly ordered *before* any domain code in §4.6, and a
single task doc covering the whole monorepo would bury three independent go/no-go decisions
(D-06/D-18/D-19) inside a much larger diff, making it harder to record each fallback decision
against its own register entry.

## Porquê

`docs/90-deferred-register.md` and `docs/04-per-stage-technical-specification.md` §4.6 both
independently name these three items as the correct week-1 order, for the same reason: each
has a documented, cheap fallback *if resolved now*, and each becomes expensive if discovered
mid-build. Concretely:

- If GDAL/tippecanoe can't be made to run in the worker image, every ingest and tiling stage
  built on top of it (§4.1, §3.4 "map tiles") is built on sand — better to know in week 1
  than to build stages 1–5 first and hit this in week 6, per the register's own framing.
- If Vitest can't resolve Nest's decorator metadata, the "tests all the time" discipline
  ([[tests-are-first-class]] memory, §3.10) needs a different runner *before* the bulk of
  test-heavy code exists, not after 90%-coverage-floor modules are already written against
  the wrong harness.
- If `ts-rest` + current Nest major don't integrate, the whole "typed end to end, no codegen"
  contract story (§3.2, §3.9 dependency rules) needs the `orval` fallback decided before
  `apps/web` or any real route surface is built against one assumption or the other.

This is also the first code this repo will contain, so it is the first place CLAUDE.md's
process (task doc before code, CLI-first scaffolding, docs updated after) actually gets
exercised rather than just specified.

## Ficheiros afectados

| File | Change type | Notes |
|------|-------------|-------|
| `pnpm-workspace.yaml` | new | workspaces: `apps/*`, `packages/*` |
| `turbo.json` | new | `build`/`test` task graph, remote cache off by default |
| `package.json` | new | root, pnpm-managed |
| `packages/config/` | new | shared tsconfig base, shared vitest config base |
| `apps/api/` | new | NestJS + Fastify, one ts-rest health route |
| `packages/contracts/` | new | ts-rest router + Zod schema, health-check only |
| `apps/worker/` | new | NestJS standalone context, one GDAL/tippecanoe spike task |
| `infra/Dockerfile.worker` | new | `node:24` + `gdal-bin` + tippecanoe |
| `infra/Dockerfile.api` | new | plain `node:24-slim`, per §3.9 |
| `infra/docker-compose.yml` | new | local `postgis` + `minio` |
| `.github/workflows/ci.yml` | new | `turbo run build test` |
| `docs/90-deferred-register.md` | edit | update D-06/D-18/D-19 status (resolved, or fallback chosen and why) |
| `docs/00-README.md` | edit | note code scaffolding has started; stack table stays as-is unless a fallback changes it |
| `CLAUDE.md` | edit, conditional | only if a fallback changes the decided stack (e.g. `orval` instead of `ts-rest`, or Jest instead of Vitest for `apps/*`) |
| `session-handoff` (memory) | edit | record spike outcomes and that code scaffolding has begun, once this task lands |
