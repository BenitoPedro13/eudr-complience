import { Module } from '@nestjs/common';
import { RiskService } from './risk.service.js';

/**
 * `RiskModule` — Stage 4a: risk overlay and verdicts (§4.4).
 *
 * Overlays plot geometries against risk feature layers and applies verdict
 * rules. This is the v2 service-extraction candidate (§3.7).
 * `RiskService` is the only injectable surface.
 */
@Module({
  providers: [RiskService],
  exports: [RiskService],
})
export class RiskModule {}
