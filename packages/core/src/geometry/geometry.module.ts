import { Module } from '@nestjs/common';
import { GeometryService } from './geometry.service.js';

/**
 * `GeometryModule` — Stage 2 (§4.2).
 *
 * Exports only `GeometryService`, which is the sole public interface.
 * `OverlayRepository` and future internal providers are **not** exported
 * (§3.2: "unexported provider is not injectable elsewhere, full stop").
 */
@Module({
  providers: [GeometryService],
  exports: [GeometryService],
})
export class GeometryModule {}
