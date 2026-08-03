# Workflow Guidelines — Lastro (EUDR Compliance Platform)

> This file follows a portable process template (plan before you touch anything, lean on
> existing tooling while you work, treat documentation as part of the deliverable when you
> finish) instantiated for this specific project. Section 0 is Lastro-specific; sections
> 1–4 are the portable rules with paths and examples adapted to this repo's actual layout.
>
> The philosophy in one line: **Plan before you write, lean on existing tooling while you
> work, and treat documentation as part of the deliverable when you finish.**

---

## 0. Project context — Lastro (EUDR Compliance Platform)

**Specification-stage project with implementation underway.** The spec still leads, but code now exists: a pnpm/Turborepo monorepo with `apps/api`, `apps/worker`, `packages/contracts`, `packages/config`, the full `packages/db` schema and migrations, Nest domain modules in `packages/core`, and pure verdict/mass-balance logic in `packages/geo`. Working title: **Lastro** ("lastro" = backing/collateral/ballast — the evidence that backs a claim).

A supplier-side evidence system for Brazilian cooperatives and exporters: ingests existing
CAR polygons in bulk, reconciles them against production plots, overlays them against
published deforestation and legality layers, and emits a per-shipment evidence pack the EU
buyer attaches to their Due Diligence Statement. **Not building** in v0: custom satellite
change detection, the mobile app — both are section-1 arguments, not throwaway remarks.

### Start here

1. The `session-handoff` memory — full continuity record: decisions, conflicts resolved,
   where to resume. It lives in the memory directory indexed by `MEMORY.md`, not in this
   repo.
2. `docs/00-README.md` — status table for all 12 sections and the decided stack.
3. `docs/90-deferred-register.md` — **living document**. Everything postponed lives here.

**Status:** all 12 specification sections are drafted. Implementation has moved through the
hardened scaffold, the full `packages/db` schema/migrations/testcontainers harness, and now
`packages/geo`'s pure verdict + mass-balance layer (AC-4.5 through AC-4.7 plus the
validation primitives required by AC-4.8 and AC-4.9). The next code step
remains governed by `docs/04-per-stage-technical-specification.md` §4.6 and the ordering rules
in `docs/90-deferred-register.md`; C-02 still blocks real producer data and I11 still blocks
commercial dossiers built from uncleared datasets.

### Stack (decided — see `docs/03-system-architecture.md` §3.2)

All-TypeScript pnpm + Turborepo monorepo, scaffolded and hardened:

| Layer | Choice |
|---|---|
| Backend | **NestJS** + Fastify, `apps/api` |
| Workers | NestJS standalone context + `graphile-worker`, `apps/worker` |
| Contract | `ts-rest` + Zod in `packages/contracts` — typed end to end, no codegen |
| Frontend | Next.js App Router — **always the latest stable major**, never a pinned number (see §2.0) |
| Components | **shadcn/ui** — added via its own CLI, never hand-authored (see §2.0) |
| Data | PostgreSQL 16 + PostGIS 3.4, Drizzle in `packages/db` (sole schema owner) |
| Heavy lifting | PostGIS (C++) and GDAL/tippecanoe CLI — never in application code |
| Objects | Cloudflare R2 |
| Tests | Vitest + testcontainers against **real PostGIS**, `fast-check`, golden fixtures |

Do not reopen the Python or Go question without hitting a documented trigger in §3.7.

**Post-scaffold hardening note (2026-08-03):** The week-1 scaffold now pins the geometry-producing toolchain: all Node/PostGIS/MinIO images are digest-pinned, `gdal-bin` is apt-version-pinned, and `apps/worker` captures `ogr2ogr`/`tippecanoe` versions as structured data. Turbo declares env inputs, `.env.example` travels with the Zod env schema, CI builds and smoke-tests both Docker images, and `eslint-plugin-boundaries` enforces the package layering before domain code lands. See `docs/tasks/TASK-reproducible-toolchain.md`, `TASK-config-consolidation.md`, `TASK-runtime-and-ci-hardening.md`, and D-29 through D-31.

**Pure domain layer note (2026-08-03):** `@lastro/geo` now owns the canonical verdict union,
ordered/versioned verdict rules, and decimal custody allocation. It has no I/O or workspace
runtime dependency, and meets the §3.10 floor with 100% lines/functions and 90.51% branches.
Database graph loading and insert-time cycle enforcement remain explicitly deferred as D-32;
commodity yield defaults remain unverified as V-12/D-33.

**Version numbers written anywhere in this file (Next.js, NestJS, Drizzle, etc.) are a snapshot
at time of writing, not a pin.** Treat every one as potentially stale — see §2.0 before
scaffolding or adding a dependency for any of them.

### How to write in this repo

- **Never invent an API, endpoint, licence term or dataset property.** Write
  `[VERIFY: what to check and where]` inline instead. Nothing with legal consequence may
  rest on an unverified claim.
- **Nothing is deferred silently.** Every postponement goes in
  `docs/90-deferred-register.md` — `C-xx` compliance obligations with hard deadlines,
  `V-xx` unverified claims ranked by consequence, `D-xx` deliberate debt with triggers.
- **Challenge the premise**, including the brief's. Four such challenges in section 1
  changed scope.
- Be specific to the point of discomfort: named libraries and versions, function
  signatures, numeric thresholds. No acceptance criterion may use "works", "correct",
  "accurate" or "performant".
- Prefer boring proven technology. Cut ruthlessly. Separate legally required from
  commercially desirable.
- English prose, Portuguese UI copy examples. CRS always stated explicitly. BRL, hectares,
  kg, UTC.

### Tests

Tests are a first-class requirement, not a phase, once implementation starts. Vitest +
testcontainers against **real PostGIS** running the real migration history; `fast-check` for
properties; golden fixtures. **Mocking the database is banned in `packages/core` and
`packages/db`** — that rule demands more real testing, not less.

Every acceptance criterion is written as a measurable threshold naming its fixture tier, so
it can be written as a failing test before implementation. The governing worry: the worst
bug in this system is a plausible wrong answer.

### Two things that must not break

- **AC-5.10** — replaying an archived analysis run from its pinned dataset versions
  reproduces an identical manifest hash. This is the 2029 audit, executed in CI today.
- **AC-3.5** — no false auto-accept. Never silently attach the wrong farm to a shipment.

---

## 1. Plan before executing — write a task document first

**Rule:** Before editing or creating **any** code file, always write a task document at
`docs/tasks/TASK-<slug>.md` describing the work. No exceptions for "small" changes — a
change that looks like a one-liner often hides assumptions worth surfacing first.

This applies once implementation begins. For the current spec-writing phase, the equivalent
discipline is already in place: each numbered section (`docs/0N-*.md`) is drafted, tracked
in `docs/00-README.md`'s status table, and anything postponed out of it goes straight into
`docs/90-deferred-register.md` rather than being silently dropped — that combination *is*
the plan-before-you-write step for spec content. Once section 12 closes and code work
starts, switch to task documents for every implementation change.

### 1.1 Required sections

Every task document must contain these four sections, in this order:

1. **Current scenario (`Cenário actual`)** — How it works *today*. What exists, what the
   relevant code/flow does right now, and specifically what is broken, blocked, missing, or
   limiting. Be concrete: name the files, functions, endpoints, env vars, or tables
   involved. If there is a bug, describe the exact observed behaviour and (if known) the
   root cause.

2. **Planned changes (`Mudanças planeadas`)** — What will change, **file by file**.
   Describe the new behaviour, not just "edit X". For each file, say what is being added,
   modified, or removed and how the pieces connect. If there are alternatives you
   considered and rejected, note them briefly so the reviewer understands the choice.

3. **Why (`Porquê`)** — Justification with business and/or technical context. Why is this
   the right change? What problem does it solve, what does it unblock, what does it cost?
   This is the section that lets a reviewer agree or push back *before* code exists.

4. **Affected files (`Ficheiros afectados`)** — A table listing every file the change
   touches, with the type of change:

   | File | Change type | Notes |
   |------|-------------|-------|
   | `apps/api/src/foo.service.ts` | edit | add `bar()` method |
   | `packages/contracts/src/baz.ts` | new | new Zod schema |
   | `apps/api/src/old.ts` | removal | superseded by `foo.service.ts` |

### 1.2 How to apply it

- **Write the document silently.** Do not dump its full contents into the chat. Create the
  file, then point the user at it (or summarize in 2–3 lines) and wait for alignment when
  the change is significant. Only proceed to code after the user has reviewed/approved.
- **One document per task / unit of work.** Use a short, descriptive kebab-case slug:
  `TASK-car-ingest-pipeline.md`, `TASK-fix-manifest-hash-drift.md`.
- **Keep it in sync.** If the plan changes mid-task, update the document — it is a living
  record of intent, not a write-once artifact.
- **The document is the contract.** When in doubt about scope, the task doc is the source
  of truth for what was agreed. It does not replace `docs/90-deferred-register.md` — any
  postponement discovered while writing or executing a task doc still goes into the
  register, not just noted in the task doc.

### 1.3 Why this matters

The user wants **review and alignment before code is written**. This avoids doing work that
gets rejected, forces the thinking to happen up front, and leaves a durable trail of *why*
each change was made — useful in 2029 when the reasoning behind an AC-5.10-relevant decision
is no longer obvious.

---

## 2. Use CLIs, generators, and SDKs — don't write everything by hand

**Rule:** Prefer invoking existing, canonical tooling over reimplementing logic or
hand-authoring files that a tool can generate correctly. Reach for the command first; only
hand-write when no tool fits. This matters more than usual here: the stack's whole point is
that heavy lifting runs in PostGIS/GDAL (C++), never in application code.

### 2.0 Assume your framework knowledge is outdated — check first, every time

**This is of extreme importance, not a nicety.** Frontend and framework tooling moves faster
than any model's training cutoff. Before scaffolding anything, adding a dependency, or
writing framework-specific code for **any** piece of this stack — Next.js, NestJS, Drizzle,
`ts-rest`, shadcn/ui, Turborepo, graphile-worker, all of it — do this, in order:

1. **Go to the framework's own current docs / website first.** Do not rely on remembered
   APIs, flags, or file conventions — they may already be wrong. If unsure, search for the
   current documentation rather than guessing.
2. **Use the official CLI to scaffold and generate, not a hand-written file.** `pnpm create
   next-app@latest`, `nest g resource`, `drizzle-kit generate`, `pnpm dlx shadcn@latest add
   <component>` — whatever the framework's own generator is. If the CLI can produce it,
   hand-authoring it instead is the wrong default, not a style choice.
3. **shadcn/ui specifically**: it is not a versioned dependency you install once — components
   are pulled into the repo via its CLI and the CLI/registry conventions change. Re-check its
   docs each time you add or update a component rather than reusing a pattern from memory.
4. **Take the current major version as authoritative over anything written in this file.**
   E.g. this file may say "Next.js 15" somewhere from when it was written; if the framework's
   own site says a newer major is current and stable, use that, and update this file's stack
   table to match (§3.1).

   **Real exception, not a hedge:** "current major" only wins when its *ecosystem* has caught
   up. Week-1 scaffold hit this twice — TypeScript 7.0 shipped without a programmatic API,
   which `typescript-eslint` requires, so every `package.json` in this repo pins
   `typescript@^6.0.3` until `typescript-eslint` supports TS 7 (ETA ~Oct 2026, tracked as
   D-26). Zod 4 similarly isn't supported by stable `@ts-rest/core` (only an RC is), so
   `packages/contracts` pins `zod@^3.25.76` (D-27). Confirm via the *consuming* tool's own
   supported-range statement or changelog, not just the framework's own release notes — a
   framework can ship a new major before the tools built on it catch up, and this rule exists
   to use the framework, not to blindly chase its version number into a broken toolchain.

Only fall back to hand-writing when §2.2 applies — no generator covers the case, or the
generated output would need heavy rework anyway.

### 2.1 What this looks like in practice

- **Scaffolding & generators.** `nest g resource`, `drizzle-kit generate` / `drizzle-kit
  migrate`, `pnpm create turbo`, `gh repo create`. Generated output is canonical,
  consistent, and less error-prone than hand-written equivalents.
- **Geospatial and tiling operations go through GDAL/tippecanoe/PostGIS, never
  hand-rolled.** Reprojection, polygon reconciliation, vector tiling — use `ogr2ogr`,
  `tippecanoe`, and PostGIS functions (`ST_Intersection`, `ST_MakeValid`, …) rather than
  reimplementing geometry algorithms in TypeScript. This is a stack-level decision
  (`docs/03-system-architecture.md` §3.2), not a style preference.
- **Service operations via official CLI/SDK.** Deploys, database migrations, queries,
  cloud resource changes — drive them through the official CLI (`gh`, `psql`, Cloudflare's
  `wrangler` for R2, the project's own scripts) rather than reconstructing requests, SQL, or
  config by hand.
- **Run the command, then verify the output.** When a reliable, idempotent command does the
  job, run it and check what it produced — do not recreate the result line by line.
- **Use the agent's dedicated tools.** Prefer the purpose-built file read/edit/search tools
  over improvised shell commands (`cat`, `sed`, `awk`, `echo`) when one fits.
- **Respect the project's existing tooling.** pnpm, not npm/yarn. Drizzle, not a
  hand-written migration runner. `ts-rest` contracts, not hand-synced REST types.

### 2.2 When to hand-write instead

Hand-writing is correct when: no generator/CLI covers the case; the tool's output would need
heavy rework anyway; or the generated code conflicts with established project conventions.
In those cases, still match the surrounding code's style and idioms, and if a dataset,
licence term, or API detail isn't something you can verify directly, write
`[VERIFY: ...]` rather than guessing.

### 2.3 Why this matters

Less human error, canonical and reproducible output, alignment with the project's existing
tooling — and, for the geospatial paths specifically, correctness that hand-rolled geometry
code in TypeScript could not credibly guarantee for a system whose worst failure mode is a
plausible wrong answer.

---

## 3. Update documentation after executing

**Rule:** Before considering a task **done**, update **all documentation affected** by the
change. Documentation is part of the deliverable, not an optional follow-up.

### 3.1 What to check and update

- **`CLAUDE.md`** — If the change alters architecture, decided stack, conventions, or
  either of the two invariants (AC-5.10, AC-3.5), update the corresponding section here.
- **`docs/0N-*.md`** — Whichever numbered section(s) the change actually affects. Update
  the specific subsection, don't just append a note. Update `docs/00-README.md`'s status
  table if a section's status changes.
- **`docs/90-deferred-register.md`** — Every time work surfaces a new compliance gap
  (`C-xx`), an unverified claim (`V-xx`), or deliberate debt (`D-xx`), or resolves an
  existing one, this file changes in the same pass. Never leave a `[VERIFY: ...]` tag
  written into a spec section without a corresponding register entry.
- **`session-handoff` memory** — Continuity record for decisions and conflicts resolved;
  keep it current so the next session can resume without re-deriving context.
- **`.env.example` + deploy docs** (once code exists) — Whenever env vars are added,
  renamed, or removed, the example file and deployment docs must list every variable the
  code reads. They travel together, never separately.

### 3.2 How to apply it

- Treat "docs updated" as an explicit checklist item before declaring the task complete.
- When unsure whether a doc is affected, grep for the names of the things you changed
  (entity, invariant id, dataset, env var) across `docs/*.md` to find references that went
  stale.
- Do not silently defer anything found mid-task — route it into
  `docs/90-deferred-register.md` immediately, with the right prefix and, for `C-xx`, a hard
  deadline.

### 3.3 Why this matters

Stale docs cost more than no docs here specifically: `data_source.commercial_use_ok` gates
dossier generation (invariant I11), and dossiers carry legal consequence for the EU buyer.
A doc that silently drifted from the code is exactly the "plausible wrong answer" this
project is built to avoid.

---

## 4. Project conventions — monorepo + pnpm

**Rule:** pnpm + Turborepo monorepo (decided, `docs/03-system-architecture.md` §3.2), not
yet scaffolded. Once bootstrapped:

- **pnpm is the package manager.** `pnpm install`, `pnpm add`, `pnpm dlx`,
  `pnpm --filter <pkg> run <script>`. Never `npm` or `yarn`. Commit `pnpm-lock.yaml`.
- **Target layout:**

  ```
  apps/api        NestJS + Fastify — all writes, HTTP surface
  apps/worker      NestJS standalone context + graphile-worker
  packages/contracts   ts-rest + Zod, typed end to end, no codegen
  packages/db          Drizzle — sole schema owner
  packages/core        pure business logic, no I/O
  ```

- **Shared code lives in `packages/`**, consumed via workspace deps
  (`"@lastro/contracts": "workspace:*"`), never relative cross-app imports or copy-paste.
- **Each package owns its dependencies.** Declare what you import; don't rely on hoisting.
- **Run scripts with filters.** `pnpm --filter <pkg> run <script>` over `cd`-ing in.
- **Mocking the database is banned in `packages/core` and `packages/db`** — tests there run
  against real PostGIS via testcontainers, running the real migration history. This is
  stricter than the generic monorepo convention and is not negotiable per the Tests section
  above.

**Why:** consistent tooling, real code sharing instead of duplication, fast installs, and —
combined with the no-mocking-the-database rule — tests that can actually catch the class of
bug this project is designed to guard against.

---

## TL;DR

| Phase | Rule | Output |
|-------|------|--------|
| **Stack** | pnpm + Turborepo monorepo (scaffolded and hardened) | `apps/api`, `apps/worker`, `packages/contracts`/`config`/`db`/`core`, committed `pnpm-lock.yaml`; env parsed by Zod in `packages/config`; Docker images and PostGIS pinned for AC-5.10 |
| **Before** | Write a task document first (once code exists); spec sections use `docs/0N-*.md` + the status table instead | `docs/tasks/TASK-<slug>.md` with: current scenario, planned changes (file by file), why, affected-files table |
| **During** | Use CLIs / generators / SDKs, especially PostGIS/GDAL/tippecanoe for geospatial work — never hand-rolled geometry code | Canonical, reproducible output; `[VERIFY: ...]` inline for anything unconfirmed |
| **After** | Update all affected documentation, including the deferred register | `CLAUDE.md`, `docs/0N-*.md` + `00-README.md` status table, `docs/90-deferred-register.md` (`C-xx`/`V-xx`/`D-xx`), `session-handoff` memory |

**The loop:** plan → align → build with tooling → document → done. **Never broken:**
AC-5.10 (reproducible manifest hash), AC-3.5 (no false auto-accept).
