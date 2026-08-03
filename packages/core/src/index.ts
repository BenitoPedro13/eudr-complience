/**
 * @lastro/core — domain logic as Nest modules (§3.9).
 *
 * May import `@lastro/{db, contracts, geo}`. May **not** be imported by
 * `apps/web` — that single rule is what keeps a business rule from quietly
 * appearing in a React component (enforced by eslint-plugin-boundaries).
 *
 * Module layout (§3.9):
 *   DbModule      — global Drizzle client provider
 *   GeometryModule — Stage 2: validation, repair, area, subdivision (§4.2)
 *   IngestModule  — Stage 1: file ingest via ogr2ogr (§4.1)
 *   MatchModule   — Stage 3: CAR reconciliation A→B→C (§4.3)
 *   RiskModule    — Stage 4a: risk overlay + verdict engine (§4.4)
 *   CustodyModule — Stage 4b: chain of custody + mass balance (§4.4.4)
 *   DossierModule — Stage 5: manifest assembly + PDF (§4.5)
 *   SourcesModule — Stage 0: reference dataset ingest (§5)
 *
 * Per §3.10 + CLAUDE.md §3.10: the database is never mocked in this package.
 * Tests use `startPostGis()` / `getTestDb()` from `@lastro/db` and override
 * the `DB` provider via `Test.createTestingModule`.
 */

// Shared DB provider
export { DbModule, DB } from './db/db.module.js';
export type { Db } from './db/db.module.js';

// Stage 0 — reference datasets
export { SourcesModule } from './sources/sources.module.js';
export { SourcesService } from './sources/sources.service.js';
export type { DataSourceCode, SourceIngestResult } from './sources/sources.service.js';

// Stage 1 — ingest
export { IngestModule } from './ingest/ingest.module.js';
export { IngestService } from './ingest/ingest.service.js';
export type { IngestFormat, IngestOutcome } from './ingest/ingest.service.js';

// Stage 2 — geometry pipeline
export { GeometryModule } from './geometry/geometry.module.js';
export { GeometryService } from './geometry/geometry.service.js';
export type {
  GeometryWkb,
  MultiPolygonWkb,
  ValidityReason,
  RepairOptions,
  RepairOutcome,
  SubdivideOptions,
} from './geometry/geometry.service.js';

// Stage 3 — CAR reconciliation
export { MatchModule } from './match/match.module.js';
export { MatchService } from './match/match.service.js';
export type {
  CandidateCarRecord,
  TopologicalCandidate,
  MatchVerdict,
  MatchResult,
} from './match/match.service.js';

// Stage 4a — risk overlay + verdicts
export { RiskModule } from './risk/risk.module.js';
export { RiskService } from './risk/risk.service.js';
export type {
  RiskVerdict,
  RiskFinding,
  GeometryRiskResult,
} from './risk/risk.service.js';

// Stage 4b — chain of custody + mass balance
export { CustodyModule } from './custody/custody.module.js';
export { CustodyService } from './custody/custody.service.js';
export type { MassBalanceResult } from './custody/custody.service.js';

// Stage 5 — dossier generation
export { DossierModule } from './dossier/dossier.module.js';
export { DossierService } from './dossier/dossier.service.js';
export type { DossierRecord } from './dossier/dossier.service.js';
