# TASK-config-consolidation — Make `packages/config` load-bearing and fix Turbo cache correctness

> One of three task documents from the post-scaffold architecture audit. Siblings:
> `TASK-reproducible-toolchain.md`, `TASK-runtime-and-ci-hardening.md`.

## Cenário actual

Two separate problems, grouped because the fix for both lands in the same files.

### A. Turbo's cache does not know about the environment

`turbo.json` today declares four tasks and **no** `globalEnv`, `globalDependencies`, per-task
`env`, or per-task `inputs`:

```json
{ "tasks": { "build": { "dependsOn": ["^build"], "outputs": ["dist/**"] },
             "test":  { "dependsOn": ["^build"], "outputs": [] },
             "lint":  { "outputs": [] },
             "dev":   { "cache": false, "persistent": true } } }
```

Turbo hashes only files it knows about. Environment variables it has not been told about are
invisible to the hash, so a task that reads one gets a **cache hit across different
environments**. Right now nothing reads env except `process.env.PORT` in `apps/api/src/main.ts`,
so the bug is latent — but the sibling task adds a Zod-validated env layer, `packages/db` will add
`DATABASE_URL`, and R2 credentials and dataset versions follow. At that point `turbo run test`
can replay a cached pass from a different database, and CI is the most likely place for it to
happen because that is where the environment differs most from a laptop.

This is the same failure shape the project is built to prevent: no error, no crash, just a
plausible wrong answer — a green test run that never executed against the environment it claims
to have tested. It is worth fixing *before* the first env var exists, because after that the bug
is retroactive: caches poisoned before the declaration is added stay poisoned.

Two smaller gaps in the same file: `test` declares `dependsOn: ["^build"]` but `outputs: []` with
no `inputs`, so any unrelated file touch busts the test cache; and §3.10's stated requirement —
`turbo run test --filter=...[origin/main]` for a sub-2-minute affected-only loop, called out in
§3.11's risk table as a P1 trigger — has no script wired up, so nobody will actually use it.

### B. `packages/config` is exported but imported by nobody

The package advertises two entry points:

```json
"exports": { "./tsconfig.base.json": "./tsconfig.base.json", "./vitest.base": "./vitest.base.ts" }
```

`tsconfig.base.json` is genuinely used — both apps and `packages/contracts` extend it.
`vitest.base.ts` is **dead code**: it exports `baseConfig`, and `grep` finds no importer.
`apps/api/vitest.config.mts` and `apps/worker/vitest.config.mts` each hand-roll their own config
instead. Meanwhile `apps/api/tsconfig.json` and `apps/worker/tsconfig.json` are **byte-identical**
11-line files, and `.prettierrc`/`.swcrc`/`eslint.config.mjs` are duplicated per app.

The centralisation mechanism exists and is being bypassed. That is worse than not having it: it
looks like the drift problem is solved. With two apps the duplication is invisible; §3.9's layout
calls for `apps/web`, `packages/db`, `core`, `geo`, `fixtures` — at that size, per-package configs
drift silently and the strictness flags §3.9 mandates (`strict`, `noUncheckedIndexedAccess`,
`exactOptionalPropertyTypes`) get quietly relaxed in whichever package hits a hard error first.

Also: §3.9 assigns `packages/config` a fourth responsibility that does not exist yet — **"env
parsing (Zod)"** — and §3.1 (line 102) requires Zod validation at *every* boundary including
environment variables, with types **inferred** from schemas, never declared alongside them.

Finally, `packages/config` and `packages/contracts` have **no `test` or `lint` script**, so
`turbo run test lint` silently skips them. `packages/config` is about to contain the env schema
that gates every process boot; it cannot be the one package nothing checks.

### C. Known drift, deliberately not fixed here

§3.9's toolchain line specifies **`biome` for format + most lint rules, with `eslint` retained
solely for `eslint-plugin-boundaries`**. The scaffold shipped per-app `eslint` + `prettier`
instead (`nest new`'s default). This is real drift from the spec, but migrating is churn with no
correctness payoff, and eslint is needed anyway for `eslint-plugin-boundaries`. **Decision: keep
eslint+prettier, amend §3.9 to match reality, and record the deviation as `D-30`** rather than let
it sit as an undocumented gap between spec and code. Nothing is deferred silently.

## Mudanças planeadas

### 1. `turbo.json` — edit

- `globalEnv`: `NODE_ENV`, `CI`.
- `globalDependencies`: `.env.example`, `pnpm-lock.yaml`, `packages/config/tsconfig.base.json`.
  `.env.example` earns its place — it is the declared surface of configuration, so changing it
  should invalidate everything.
- Per-task `env` on `build` and `test`, seeded with the vars introduced in the sibling task
  (`PORT`, `DATABASE_URL`, `LOG_LEVEL`), so the declaration exists *before* the first reader.
- `inputs` on `test` so unrelated file touches stop busting its cache.
- Keep `dev` as `cache: false, persistent: true` — correct as-is.

### 2. Root `package.json` — edit

Add `test:affected` → `turbo run test --filter=...[origin/main]`, the §3.10 loop. Add
`lint`/`format` passthroughs consistent with what each package actually exposes.

### 3. `packages/config/vitest.base.ts` — edit; both apps' `vitest.config.mts` — edit

Have each app's config extend the shared base via `mergeConfig`, keeping only its genuinely
per-app part: the `unplugin-swc` plugin, which is required for Nest decorator metadata (D-18) and
must stay per-app. This turns dead code into the single place test config is defined.

**Care required (D-28, footgun 2):** `.swcrc`'s top-level `exclude` is global to *any* `@swc/core`
consumer in the process and breaks Vitest's transform. Do not touch `.swcrc`; spec-file exclusion
stays in `nest-cli.json`'s CLI-level `options.ignore`.

### 4. `packages/config/tsconfig.nest.json` — new; both apps' `tsconfig.json` — edit

Extract the byte-identical NestJS-app fragment (`module`/`moduleResolution: nodenext`,
`resolvePackageJsonExports`, decorator metadata, `target: ES2023`, `incremental`) into a shared
base extending `tsconfig.base.json`. Each app then carries only `outDir`/`rootDir`.

**Care required (D-28, footgun 1):** `rootDir` **must stay in each app's own tsconfig** —
`@nestjs/cli` derives `stripLeadingPaths: !tsOptions?.rootDir`, and both apps counteract it with
an explicit `nest-cli.json` `options.stripLeadingPaths: true`. Get this wrong and the build emits
`dist/src/main.js`, breaking `node dist/main.js` in both Dockerfiles. Verified by an actual build,
not by reading.

### 5. `packages/config/src/env.ts` — new

The §3.9 "env parsing (Zod)" responsibility. A Zod schema for the currently-real variables only
(`NODE_ENV`, `PORT`, `LOG_LEVEL`, and `DATABASE_URL` as optional until `packages/db` exists), with
the type **inferred** via `z.infer`, never declared alongside (§3.1). Exports a `parseEnv` that
throws a readable aggregated error. Speculative variables are not invented — vars get added when
a reader exists, and `.env.example` moves with them (CLAUDE.md §3.1).

`packages/config` pins `zod@^3.25.76` to match `packages/contracts` (D-27 — Zod 4 is blocked by
`@ts-rest/core@3.52.1`'s stable peer range). Two Zod majors in one workspace would be its own bug.

### 6. `packages/config/package.json`, `packages/contracts/package.json` — edit

Add `test` and `lint` scripts so `turbo run test lint` covers them. Add `./env` to `config`'s
`exports`, plus the `build` script the new `src/env.ts` requires.

### 7. `packages/config/src/env.spec.ts` — new

Tests the env schema directly: valid input parses; a missing required var and a malformed one each
produce a readable error naming the variable. This is the closed feedback loop for step 5 — a
process that boots with silently-wrong config is exactly the failure mode being designed out.

## Porquê

**A (Turbo env):** prevents a class of silent false-green that this project cannot tolerate, at
the cost of ~10 lines of JSON, and it must land before the first env reader or the fix is
retroactive against already-poisoned caches.

**B (`packages/config`):** the mechanism is already paid for and is being bypassed; the marginal
cost of using it is near zero today and rises with every package added. The env schema is required
by §3.9 and §3.1 and is a prerequisite for the sibling task's fail-fast boot.

**C (biome):** documented rather than fixed, because the spec's own reason for eslint
(`eslint-plugin-boundaries`) means eslint stays regardless, and a format-tool migration buys no
correctness. Recorded as `D-30` so the gap is visible, per CLAUDE.md's no-silent-deferral rule.

**Cost:** a shared config base means a change in `packages/config` can break every package at once.
Accepted — that is the point, and it is what `turbo run build test lint` across the workspace is
for.

## Ficheiros afectados

| File | Change type | Notes |
|------|-------------|-------|
| `turbo.json` | edit | `globalEnv`, `globalDependencies`, per-task `env`/`inputs` |
| `package.json` (root) | edit | `test:affected` (§3.10 loop), lint/format passthroughs |
| `packages/config/vitest.base.ts` | edit | become the real shared base |
| `packages/config/tsconfig.nest.json` | new | shared NestJS-app tsconfig fragment |
| `packages/config/src/env.ts` | new | Zod env schema, type inferred (§3.9, §3.1) |
| `packages/config/src/env.spec.ts` | new | valid / missing / malformed cases |
| `packages/config/package.json` | edit | `./env` export, build/test/lint scripts, zod pin |
| `packages/contracts/package.json` | edit | test/lint scripts |
| `apps/api/vitest.config.mts` | edit | extend shared base, keep `unplugin-swc` |
| `apps/worker/vitest.config.mts` | edit | extend shared base, keep `unplugin-swc` |
| `apps/api/tsconfig.json` | edit | extend `tsconfig.nest.json`; **keep `rootDir`** (D-28) |
| `apps/worker/tsconfig.json` | edit | extend `tsconfig.nest.json`; **keep `rootDir`** (D-28) |
| `docs/03-system-architecture.md` | edit | §3.9 toolchain line: eslint+prettier, not biome |
| `docs/90-deferred-register.md` | edit | new `D-30` (biome deviation) |

## Validation

- **Turbo env, the actual bug:** run `turbo run build test`, change a declared env var, re-run,
  confirm a **cache miss**. Re-run unchanged, confirm a **hit**. Both directions, or the
  declaration is not doing what it claims.
- **Config no longer dead:** `grep -r "@lastro/config"` shows both apps importing the vitest base
  and the nest tsconfig; `turbo run build test lint` green across all packages including the two
  that previously had no scripts.
- **D-28 regression guard:** after the tsconfig extraction, assert `apps/*/dist/main.js` exists
  (not `dist/src/main.js`) and `node dist/main.js` still boots. This footgun is documented as
  something every scaffold hits; the shared-tsconfig change is exactly when it would resurface.
- **Env schema:** unit tests for valid/missing/malformed, each producing a readable error.
- D-18/D-19 spike tests stay green — they are three resolved register entries' evidence.
