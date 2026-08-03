import { Injectable, Inject } from '@nestjs/common';
import type { Verdict } from '@lastro/geo';
import { DB, type Db } from '../db/db.module.js';

export type RiskVerdict = Verdict;

export interface RiskFinding {
  dataSourceCode: string;
  datasetVersionId: bigint;
  overlapHa: number;
  severity: 'alert' | 'warning' | 'info';
  label: string;
}

export interface GeometryRiskResult {
  verdict: RiskVerdict;
  findings: RiskFinding[];
  isClean: boolean;
}

/**
 * `RiskService` — Stage 4a: overlay and verdict engine (§4.4).
 *
 * Public surface: `evaluateGeometry` and `evaluatePortfolio`.
 * Internal: `OverlayRepository`, `VerdictRuleEngine` are NOT exported.
 *
 * TODO: ST_Intersection with each active risk_feature layer, verdict rules,
 * write analysis_result + finding rows, call mass-balance from packages/geo.
 */
@Injectable()
export class RiskService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async evaluateGeometry(
    _geometryId: bigint,
    _runId: bigint,
  ): Promise<GeometryRiskResult> {
    throw new Error('RiskService.evaluateGeometry not yet implemented');
  }

  async evaluatePortfolio(
    _orgId: string,
    _runId: bigint,
  ): Promise<GeometryRiskResult[]> {
    throw new Error('RiskService.evaluatePortfolio not yet implemented');
  }
}
