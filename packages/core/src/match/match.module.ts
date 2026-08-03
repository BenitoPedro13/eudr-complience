import { Module } from '@nestjs/common';
import { MatchService } from './match.service.js';

/**
 * `MatchModule` — Stage 3: CAR reconciliation (§4.3).
 *
 * Three-stage pipeline (A: bbox candidates, B: topological survivors,
 * C: exact overlap ≤10) to reconcile a plot geometry with CAR records.
 */
@Module({
  providers: [MatchService],
  exports: [MatchService],
})
export class MatchModule {}
