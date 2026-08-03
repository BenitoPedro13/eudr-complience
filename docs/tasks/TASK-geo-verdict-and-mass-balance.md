# TASK — `packages/geo`: verdict rule engine + mass balance

Slug: `geo-verdict-and-mass-balance`
Date: 2026-08-03

## 1. Cenário actual (current scenario)

`docs/04-per-stage-technical-specification.md` §4.6 fixes the build order:

1. week-1 spikes — **done** (D-06, D-18, D-19 closed)
2. **`packages/geo` + verdict rules + mass balance** — *not started*
3. `packages/db` schema + migrations + testcontainers — **done** (commit `6b88191`)
4. `fixtures:fetch` — not started
5. Stage 2 (geometry) — partially done in `packages/core/src/geometry`
6. …

Step 2 is the only item before step 3 that has no code at all. Today:

- `packages/geo` **does not exist** on disk. It is referenced in
  `eslint.config.mjs` (`{ type: 'pkg-geo', pattern: 'packages/geo' }` plus a
  `forbid('pkg-geo', …)` policy), in `docs/03-system-architecture.md` §3.9
  (dependency graph, "pure, portable, no I/O"), §3.10 (pure-unit test tier,
  90% branch floor), and §4.6. The boundary rule therefore currently guards a
  directory that is empty.
- The verdict rule table of §4.4.3 (9 ordered rules) exists only as prose.
  `packages/core/src/risk/risk.service.ts` throws
  `RiskService.evaluateGeometry not yet implemented` and its local
  `RiskVerdict` type is **wrong**: it says
  `'compliant' | 'non_compliant' | 'inconclusive'`, while `packages/db`
  (`verdictEnum`, `schema/app.ts:108`) and §4.4.3 both say
  `compliant | needs_review | non_compliant | insufficient_data`. That drift is
  exactly the kind of silent divergence the verdict engine should own centrally.
- Mass balance (§4.4.4) exists only as the `allocate()` signature in the spec.
  `packages/core/src/custody/custody.service.ts` throws
  `CustodyService.validateShipment not yet implemented`.
- Consequently AC-4.5 (verdict totality), AC-4.6 (point plots never
  `non_compliant` on advisory evidence alone), AC-4.7 (allocation conserves kg
  within 1e-6), AC-4.8 (unbalanced graph blocks dossier generation) and AC-4.9
  (cycle rejected) have no test that can even be written.

Both pieces are **pure functions with zero I/O** — they need no fixtures, no
PostGIS, and no dataset licence to be correct, which is why §4.6 puts them
before everything geographic.

## 2. Mudanças planeadas (planned changes)

New workspace package `packages/geo` (`@lastro/geo`), pure TypeScript, ESM,
built with `tsc`, tested with Vitest. **No `@lastro/*` runtime import, no Nest,
no Drizzle, no I/O** — enforced by the existing `forbid('pkg-geo', …)` policy.
The only workspace relationship is the dev-time shared TypeScript config, so
the built package runs unchanged in Node, the browser, and the v1 React Native
app (§3.2).

Runtime dependency: `decimal.js` — §4.4.4 requires "all arithmetic in `numeric`,
never JS `number`, and rounding only at presentation". `decimal.js` is the
boring, proven choice for that, and it is dependency-free and browser-safe.

### `packages/geo/package.json` (new)
Name `@lastro/geo`, `type: module`, `main`/`types` → `dist`, scripts
`build`/`lint`/`test` matching the other packages. Deps: `decimal.js`. Dev deps:
`typescript@^6.0.3` (D-26 pin), `vitest`, `@vitest/coverage-v8`, and
`fast-check`. Tests may use Node APIs through Vitest's own environment, but the
compiled `src` package has no Node type dependency.

### `packages/geo/tsconfig.json` (new)
Extends `@lastro/config/tsconfig.base.json`; `rootDir: src`, `outDir: dist`,
excludes `*.spec.ts`. **No `types: ["node"]`** — the package must compile without
Node typings to keep the browser/React Native promise honest.

### `packages/geo/vitest.config.ts` (new)
Plain node environment, `include: ['src/**/*.spec.ts']`, coverage thresholds set
to the §3.10 floor (90% branches/lines) for this package, since it is one of the
modules with an absolute floor. No swc plugin needed — no decorators here.

### `packages/geo/src/verdict.ts` (new)
Pure verdict rule engine, §4.4.3, versioned.

```ts
export type Verdict = 'compliant' | 'needs_review' | 'non_compliant' | 'insufficient_data';
export type FindingSeverity = 'info' | 'warning' | 'blocking';
export type FindingType =
  | 'deforestation_post_2020' | 'embargo_overlap' | 'indigenous_land_overlap'
  | 'conservation_unit_overlap' | 'no_car_match' | 'ambiguous_car_match'
  | 'lista_suja' | 'area_discrepancy' | 'geometry_repaired'
  | 'ambiguous_cutoff_year' | 'point_representation_limits_analysis';
export interface VerdictInput {
  findings: readonly Finding[];
  hasAcceptedCarMatch: boolean;
  pointRepresented: boolean;
}
export interface VerdictOutcome { verdict: Verdict; rule: number; rulesetVersion: string; reasons: string[]; }
export const RULESET_VERSION = 'verdict-v1';
export function evaluateVerdict(input: VerdictInput): VerdictOutcome;
```

The nine rules of §4.4.3 are evaluated in order and the **first** match wins;
the matched rule number is returned so the UI and the dossier can cite it
(§7.3 requires the reason to be displayable). The `FindingType` list is copied
from the `analysis_finding.finding_type` comment in
`packages/db/src/schema/app.ts` plus the two §4.4 types that comment omits
(`ambiguous_cutoff_year` from §4.4.1, `point_representation_limits_analysis`
from §4.4.2); adding them is a schema-comment fix, not a schema change, since
the column is `text`.

Rule 4.6/AC-4.6 is enforced structurally: an advisory finding carries
`advisory: true` and the engine treats an advisory finding as at most
`warning`, never `blocking`, regardless of its declared severity.

Rule 7's geometry-repair threshold is explicit:
`Finding.repairAreaDeltaPct` is a decimal string, and `geometry_repaired` fires
rule 7 only when the absolute delta is greater than 1%. Severity alone is not
used as a proxy for that numeric threshold.

### `packages/geo/src/verdict.spec.ts` (new)
- **AC-4.5** — exhaustive: every subset of the finding-type × severity space
  (bounded enumeration over the defined finding types, both `hasAcceptedCarMatch`
  values and both `pointRepresented` values) maps to exactly one verdict and the
  function is total (never throws, never returns undefined).
- **AC-4.6** — property test: for point-represented plots whose only
  deforestation evidence is `advisory`, the verdict is never `non_compliant`.
- Rule-ordering tests: a blocking finding beats everything (rule 1); no CAR
  match on a polygon plot yields `insufficient_data` (rule 2) and not
  `compliant`; ambiguous cut-off year yields `needs_review` (rule 7).

### `packages/geo/src/mass-balance.ts` (new)
Pure §4.4.4 arithmetic over a caller-supplied graph — the package never reads
the database; `packages/core` will pass rows in.

```ts
export interface LotInputEdge { lotId: string; srcDeliveryId?: string; srcLotId?: string; quantityKg: string; yieldFactor: string; }
export interface CustodyGraph { lots, deliveries, lotInputs, shipmentLines }
export function topologicalOrder(graph): string[];            // throws CycleError — I5 / AC-4.9
export function validateConservation(graph): ConservationViolation[];  // I6 / AC-4.8
export function allocate(graph, shipmentId): AllocationResult;         // AC-4.7
```

All quantities cross the boundary as **decimal strings** (what Drizzle returns
for `numeric`), are computed with an isolated 40-digit `Decimal` constructor,
and are returned as unrounded strings. Never `number`. `allocate` walks backwards from `shipment_line` through lots to
deliveries to plots, applying `yield_factor` per edge and splitting
proportionally by produced-output share. `Contribution.kg` remains in the
shipment's output-equivalent kg, so contributions sum to the shipment quantity;
raw source-input kg is an intermediate used only to continue walking into an
upstream lot and is not mixed into the result. It refuses to run when
`validateConservation` returns violations (the pure blocking primitive for
AC-4.8, with the violating lot named), when a consumed lot has no declared
inputs, or when the graph has a cycle (the pure-function prerequisite for
AC-4.9; insert-time enforcement is D-32).

Verdict aggregation for the shipment uses a documented severity order
(`non_compliant` > `insufficient_data` > `needs_review` > `compliant`) so
`worstVerdict` is deterministic.

### `packages/geo/src/mass-balance.spec.ts` (new)
- **AC-4.7** — `fast-check` property, 2,000 cases: generated lot graphs allocate
  output-equivalent kilograms summing to the shipment quantity within 1e-6,
  contribution shares sum to 100%, and no reported delivery contribution
  exceeds its available quantity over the generated factor set.
- **AC-4.8** — a deliberately unbalanced graph is rejected with the violating
  lot id, and `allocate` throws rather than returning partial numbers.
- **AC-4.9** — a cyclic `lot_input` graph throws `CycleError` naming the cycle.
- Determinism: the same graph allocates byte-identical strings across runs.

### `packages/geo/src/index.ts` (new)
Public surface: everything above. Nothing else.

### `packages/core/src/risk/risk.service.ts` (edit)
Replace the local, wrong `RiskVerdict` union with a re-export of
`Verdict` from `@lastro/geo`, so `packages/core`, `packages/db`'s
`verdictEnum` and §4.4.3 cannot drift. The service still throws
`not yet implemented` — wiring the overlay SQL is Stage 4 work and a separate
task.

### `packages/core/package.json` (edit)
Add `"@lastro/geo": "workspace:*"` — allowed by §3.9 (`packages/core →
packages/{db, contracts, geo}`).

### `packages/db/src/schema/app.ts` (edit, comment only)
Extend the `finding_type` doc comment with the two §4.4 types it omits. No DDL
change, so no migration.

### Docs (edit)
`docs/02-domain-model-and-data-dictionary.md` I6 (consumed or shipped lots must
have declared inputs), `docs/00-README.md` status table + narrative,
`docs/03-system-architecture.md` §3.9 (package now exists),
`docs/04-per-stage-technical-specification.md` §4.6 (step 2 done),
`docs/10-delivery-plan.md` Phase 0 completion + stale completed items,
`docs/90-deferred-register.md` (new D-xx for the deferred integration named below),
and `CLAUDE.md` stack/status note.

### Rejected alternatives
- **Putting the verdict engine in `packages/core`.** It would then be
  unreachable from `apps/web`, which §7.3 needs in order to explain a verdict in
  the UI without duplicating the rules. §3.9 already places it in `geo`.
- **`number` arithmetic with an epsilon.** §4.4.4 forbids it explicitly; a
  conservation failure caused by float drift reads to the user as a bug.
- **`big.js`/`bignumber.js`** — equivalent, but `decimal.js` is the one already
  named across the ecosystem this repo pins and has the `toFixed`/`comparedTo`
  surface the conservation checks need.

## 3. Porquê (why)

- It is the **next item in the spec's own build order** (§4.6 step 2) and the
  only pure-logic prerequisite with nothing on disk.
- It is the cheapest place in the system to catch the most consequential class
  of bug: §3.10 puts the verdict engine and mass balance in the "pure unit" tier
  precisely because they "cover the logic most likely to be subtly wrong", and
  they need **zero** data to test — no fixture fetch, no licence clearance, no
  PostGIS container.
- It unblocks Stage 4 (`RiskService`, `CustodyService`), which are otherwise
  blocked on a verdict definition that currently exists in three places with two
  different value sets.
- It implements AC-4.5 through AC-4.7 and the pure validation primitives for
  AC-4.8 and AC-4.9. Dossier-service blocking and insert-time cycle enforcement
  remain explicitly deferred as D-32.
- Cost: one new workspace package and one runtime dependency (`decimal.js`).
  No schema change, no migration, no infrastructure.

## 4. Ficheiros afectados (affected files)

| File | Change type | Notes |
|---|---|---|
| `packages/geo/package.json` | new | `@lastro/geo`, dep `decimal.js`, dev `fast-check` |
| `packages/geo/tsconfig.json` | new | extends config base; no `node` types |
| `packages/geo/vitest.config.ts` | new | node env, 90% branch floor (§3.10) |
| `packages/geo/src/index.ts` | new | public surface |
| `packages/geo/src/verdict.ts` | new | §4.4.3 rule engine, `RULESET_VERSION` |
| `packages/geo/src/verdict.spec.ts` | new | AC-4.5, AC-4.6, rule ordering |
| `packages/geo/src/mass-balance.ts` | new | §4.4.4 topological sort, conservation, allocation |
| `packages/geo/src/mass-balance.spec.ts` | new | AC-4.7, AC-4.8, AC-4.9, determinism |
| `packages/core/package.json` | edit | add `@lastro/geo` workspace dep |
| `packages/core/src/risk/risk.service.ts` | edit | use canonical `Verdict`; drop wrong union |
| `packages/db/src/schema/app.ts` | edit | comment-only: two missing finding types |
| `pnpm-lock.yaml` | edit | new package + `decimal.js`, `fast-check` |
| `docs/02-domain-model-and-data-dictionary.md` | edit | I6 names untraceable consumed lots as invalid |
| `docs/00-README.md` | edit | status table + narrative |
| `docs/03-system-architecture.md` | edit | §3.9 package now exists |
| `docs/04-per-stage-technical-specification.md` | edit | §4.6 step 2 done |
| `docs/10-delivery-plan.md` | edit | Phase 0 completion + Phase 2 integration wording |
| `docs/90-deferred-register.md` | edit | new deferred entries (below) |
| `CLAUDE.md` | edit | stack/status note |
| `docs/tasks/TASK-geo-verdict-and-mass-balance.md` | new | plan, deferrals, completion record, and implemented semantics |

## 5. Deferrals this task creates

Routed into `docs/90-deferred-register.md` in the same pass, not later:

- **D-32** — `allocate()` operates on a caller-supplied in-memory graph. Loading
  that graph from Postgres, and enforcing I5 at insert time via the recursive-CTE
  trigger §2 specifies, is Stage 4b work in `packages/core` + a migration.
  Trigger: first real custody data.
- **D-33** — `yield_factor` defaults stay user-supplied. The coffee cereja →
  beneficiado ≈ 0.5 figure remains `[VERIFY with Embrapa Café]` (existing V-item)
  and this package deliberately hard-codes no commodity default.

## 6. Completion record

Implemented on 2026-08-03. Validation at completion:

- 35 pure unit/property tests pass: AC-4.5 through AC-4.7 plus the pure
  validation primitives used by AC-4.8 and AC-4.9. Dossier blocking and
  insert-time rejection remain D-32.
- `fast-check` runs 2,000 generated graphs for allocation conservation and 2,000
  for delivery over-allocation.
- V8 coverage: 100% lines/functions and 90.51% branches (floor: 90%).
- `@lastro/geo`, `@lastro/core`, and `@lastro/db` build/type-check successfully.
