import { Injectable, Inject } from '@nestjs/common';
import { DB, type Db } from '../db/db.module.js';

export interface CandidateCarRecord {
  carRecordId: bigint;
  bboxOverlapRatio: number;
}

export interface TopologicalCandidate extends CandidateCarRecord {
  intersects: boolean;
}

export type MatchVerdict =
  | 'matched'
  | 'ambiguous'
  | 'unmatched'
  | 'review_required';

export interface MatchResult {
  verdict: MatchVerdict;
  carRecordId?: bigint;
  /** Jaccard similarity coefficient. intersection / union. */
  jaccardScore?: number;
  candidates: TopologicalCandidate[];
  durationMs: number;
}

/**
 * `MatchService` — Stage 3: CAR reconciliation (§4.3).
 *
 * TODO: Stage A GiST bbox scan, Stage B ST_Intersects, Stage C Jaccard score.
 */
@Injectable()
export class MatchService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async matchGeometry(
    _geometryId: bigint,
    _runId: bigint,
  ): Promise<MatchResult> {
    throw new Error('MatchService.matchGeometry not yet implemented');
  }
}
