# TASK-runtime-and-ci-hardening — Fail-fast config, deployable images, and CI that tests what breaks

> One of three task documents from the post-scaffold architecture audit. Siblings:
> `TASK-reproducible-toolchain.md`, `TASK-config-consolidation.md`. Depends on the latter's
> `packages/config/src/env.ts`.

## Cenário actual

Four related gaps between "the scaffold builds" and "the scaffold is a deployable system".

### A. There is no configuration layer

No `.env.example` exists anywhere in the repo. `apps/api/src/main.ts` reads configuration raw:

```ts
await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
```

`apps/worker` reads none at all. Meanwhile `infra/docker-compose.yml` stands up a PostGIS with
`POSTGRES_USER/PASSWORD/DB=lastro` and a MinIO with `MINIO_ROOT_USER/PASSWORD` that **no code
connects to** — the credentials exist only in compose, and no application-side counterpart exists.

CLAUDE.md §3.1 is explicit: `.env.example` and deploy docs "must list every variable the code
reads. They travel together, never separately." §3.1 of the architecture doc (line 102) requires
Zod validation at every boundary, naming environment variables specifically. Neither holds today.

The consequence is not merely untidy. A missing or malformed `DATABASE_URL` should stop a process
at boot, loudly. If it is read ad hoc at the point of use, it instead surfaces mid-run — and a
worker that dies partway through an analysis run leaves partial state behind, which for a system
whose output is legal evidence is the expensive kind of failure.

### B. Neither bootstrap is production-shaped

`apps/api/src/main.ts` is `nest new`'s default plus a Fastify adapter. Missing:

- **`enableShutdownHooks()`** — nothing handles SIGTERM. This matters far more for the worker
  than the API: §3.2 puts heavy lifting in GDAL subprocesses writing large temp files, and a
  container killed mid-`ogr2ogr` with no shutdown hook orphans both the temp files and the
  in-flight `graphile-worker` job. Railway restarts and redeploys make SIGTERM routine, not rare.
- **Structured logging.** §3.8 specifies `pino` with every line carrying `orgId`, `analysisRunId`,
  `jobId`. Both apps use Nest's default pretty logger. Retrofitting log context after handlers
  exist means touching every call site.
- **helmet / CORS** on the API.
- **Liveness vs readiness.** `/health` returns `{ status: 'ok' }` from a controller with no
  dependencies — a correct *liveness* probe. There is no *readiness* probe, so an orchestrator
  cannot tell "process is up" from "process can serve requests" once a DB exists.

### C. The runtime images ship the entire build tree

Both Dockerfiles end with:

```dockerfile
FROM node:24-bookworm-slim AS runtime
WORKDIR /app
COPY --from=builder /app .
```

`COPY --from=builder /app .` copies **everything**: `node_modules` with all devDependencies
(`@nestjs/cli`, `typescript`, `eslint`, `vitest`, `@swc/core`), all TypeScript sources, `.turbo`,
and the turbo binary. No `pnpm prune --prod`, no `USER` directive (both run as **root** — the
worker as root *with GDAL and a from-source tippecanoe*), no `HEALTHCHECK`. The API image also
sets `ENV PORT=3000`/`EXPOSE 3000` while the worker, correctly, exposes nothing.

### D. CI does not exercise the things most likely to break

`.github/workflows/ci.yml` is one job: checkout, `pnpm/setup@v1`, `pnpm install --frozen-lockfile`,
`pnpm turbo run build test lint`.

- **The Docker images are never built.** D-06 — "the classic week-6 surprise", the register's own
  ordering rule #2 — was proven once, by hand, and nothing re-proves it. The from-source
  tippecanoe build depends on GitHub availability and a working C++ toolchain; it can break
  silently and would only be discovered at deploy. The sibling task's digest pins have the same
  exposure.
- **PostGIS is never started.** §3.10 makes tests against real PostGIS on the real migration
  history a non-negotiable build constraint, and mocking the DB is banned in `packages/core` and
  `packages/db`. CI has no service container and no testcontainers path.
- **AC-5.10 has no home in CI.** §3.10 says the pinned-input replay is "the 2029 audit, tested in
  CI today". It is tested nowhere.
- **Redundant install.** `pnpm/setup@v1` runs `pnpm install` automatically when a `package.json`
  is present (confirmed against the action's README, not memory — CLAUDE.md §2.0). The explicit
  `pnpm install --frozen-lockfile` step is therefore a **second** install, and worse, the
  *automatic* one is the one that counts and its `--frozen-lockfile` status is undocumented. CI
  could drift from the lockfile without failing.
- No dependency/digest renewal bot, which the sibling task's digest pins now require.

## Mudanças planeadas

### 1. `.env.example` — new

Every variable the code reads, with a comment per variable and safe local defaults matching
`infra/docker-compose.yml`'s credentials (so `docker compose up` plus a copy of this file is a
working local setup). Listed only when a reader exists — no speculative vars.

### 2. `apps/api/src/main.ts`, `apps/worker/src/main.ts` — edit

- Parse env via `packages/config`'s `parseEnv` **before** `NestFactory` — a bad env must fail
  before a port is bound or a DB pool is opened.
- `app.enableShutdownHooks()` in both.
- Worker: an explicit SIGTERM path that closes the Nest context, so the future `graphile-worker`
  loop and GDAL subprocesses have a documented place to drain. The current `main.ts` runs a spike
  once and exits, so this is structure for the next task, kept minimal and honest.
- API: `helmet`, CORS from config, `pino` via `nestjs-pino` with `orgId`/`analysisRunId`/`jobId`
  in the log context per §3.8.

### 3. `apps/api/src/health/` — edit

Split liveness from readiness. `/health` stays exactly as-is (liveness; it is also D-19's
evidence and its contract must not change shape). Add `/ready` to `packages/contracts` returning
a dependency-check payload, with the DB check left as a named TODO until `packages/db` exists —
declared now so the shape is fixed before there are consumers.

### 4. `infra/Dockerfile.api`, `infra/Dockerfile.worker` — edit

- Runtime stage copies only what runs: `dist` plus production `node_modules`
  (`pnpm install --prod --frozen-lockfile` or `pnpm prune --prod`), not the whole tree.
- `USER node` in both. The worker running as root with GDAL is the worse of the two.
- `HEALTHCHECK` on the API. None on the worker — it has no HTTP surface, and a fake one is worse
  than none.
- Record before/after image sizes in this document.

### 5. `.github/workflows/ci.yml` — edit

- `pnpm/setup@v1` with `install: false` and `cache: true`, then an **explicit**
  `pnpm install --frozen-lockfile`. Removes both the double install and the ambiguity about
  whether the lockfile is actually enforced. One install, known flags.
- New `docker` job building **both** images (the standing D-06 guard), with layer caching.
- New `integration` job with a PostGIS **service container pinned to the same digest** as
  `docker-compose.yml`, giving the §3.10 testcontainers path a home before `packages/db` needs it.
- A named AC-5.10 replay step that **fails loudly as not-yet-implemented** rather than passing
  vacuously — a step that silently succeeds while testing nothing is precisely the false-green
  this project exists to prevent.

### 6. `.github/dependabot.yml` — new

Weekly `npm`, `docker`, and `github-actions` ecosystems. This is the renewal mechanism the sibling
task's digest pins depend on; without it, `D-29` is an accepted risk with no mitigation.

### 7. `packages/db`, `packages/core` — new (shells)

Empty, buildable, correctly-named packages plus `eslint-plugin-boundaries` enforcing §3.9's
dependency rules:

```
apps/api     → packages/{core, db, contracts, geo}
packages/core→ packages/{db, contracts, geo}
packages/geo → nothing
apps/web     → packages/{contracts, geo}   # NEVER db, NEVER core
```

§3.9 names `eslint-plugin-boundaries` as the *sole* reason eslint is retained at all, so this is
the spec's own design, not an addition. Creating the shells now costs minutes; adding the rule
after SQL has leaked into `apps/api` costs a refactor. `packages/geo` is out of scope — it needs
turf.js and real functions, and an empty package with no rule to enforce is clutter.

## Porquê

**Business:** these are the differences between a scaffold and something that can hold customer
data. C-02 (LGPD) is the register's earliest hard deadline — "before first real member data is
loaded" — and running containers as root, with no config validation and no CI-verified deploy
image, is not a defensible posture for handling producer CPFs.

**Technical:** every item is cheaper now than later. Log context is trivial with two handlers and
invasive with fifty. Boundary rules are free before the first violation. A CI Docker job written
now catches the tippecanoe/digest breakage in the PR that causes it, rather than at deploy.

**Cost:** CI gets slower (a Docker build job is minutes, not seconds) — mitigated with layer
caching and by scoping the image job to PRs touching `infra/**`. The deliberately-failing AC-5.10
step means a red CI until it is implemented; that is the intended signal, and it is recorded as a
register entry rather than tolerated as noise.

**Rejected alternative:** a distroless or Alpine runtime base. Rejected for the worker — GDAL and
a from-source tippecanoe on musl is a fight D-06 has already won on Debian, and re-fighting it for
image size would risk a resolved register entry. Consistency across both images is worth more than
the megabytes.

## Ficheiros afectados

| File | Change type | Notes |
|------|-------------|-------|
| `.env.example` | new | every var the code reads (CLAUDE.md §3.1) |
| `apps/api/src/main.ts` | edit | parseEnv, shutdown hooks, pino, helmet, CORS |
| `apps/worker/src/main.ts` | edit | parseEnv, shutdown hooks, SIGTERM drain |
| `apps/api/src/health/health.controller.ts` | edit | add readiness alongside liveness |
| `packages/contracts/src/health.contract.ts` | edit | add `/ready`; `/health` shape unchanged (D-19) |
| `apps/api/package.json` | edit | `helmet`, `nestjs-pino`, `pino` |
| `apps/worker/package.json` | edit | `nestjs-pino`, `pino` |
| `infra/Dockerfile.api` | edit | prod-only deps, `USER node`, `HEALTHCHECK` |
| `infra/Dockerfile.worker` | edit | prod-only deps, `USER node` |
| `.github/workflows/ci.yml` | edit | explicit install; docker, integration, AC-5.10 jobs |
| `.github/dependabot.yml` | new | npm + docker + github-actions, weekly |
| `packages/db/**` | new | shell; Drizzle schema owner (§3.9) |
| `packages/core/**` | new | shell; pure domain (§3.9) |
| `eslint.config.mjs` (root) | new | `eslint-plugin-boundaries` per §3.9 |
| `docs/03-system-architecture.md` | edit | §3.5, §3.8, §3.9 |
| `docs/90-deferred-register.md` | edit | AC-5.10 CI step; readiness DB TODO |
| `docs/00-README.md` | edit | status table |

## Validation

- **Env fail-fast:** boot each app with (a) a required var missing and (b) one malformed; assert
  each exits non-zero with a readable error naming the variable. Then `grep -rn "process\.env"`
  across `apps/` and `packages/` and diff the result against `.env.example` — they must match
  exactly, which is the check CLAUDE.md §3.1's "travel together" rule actually requires.
- **Images:** `docker run` both; confirm `whoami` is not root, API `/health` returns 200,
  `docker stop` drains within the grace period rather than being killed. Record size before/after.
- **Boundaries:** add a temporary `packages/core` → `apps/api` import and confirm eslint **fails**.
  A boundary rule that has never rejected anything is not known to work.
- **CI:** push a branch, confirm every job runs; then deliberately corrupt one digest pin and
  confirm the docker job **fails**. Same reasoning as above.
- **Regression:** D-06/D-18/D-19 evidence must stay green throughout — `/health`'s contract shape
  is D-19's proof and must not change.
