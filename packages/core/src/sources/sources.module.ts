import { Module } from '@nestjs/common';
import { SourcesService } from './sources.service.js';

/**
 * `SourcesModule` — reference dataset management.
 *
 * Scheduled ingestion of PRODES, MapBiomas Alerta, DETER, CNUC/SNUC,
 * CAR records, IBAMA embargoes. Runs on the `sources` graphile-worker queue
 * (1 concurrent, 6h timeout, 1 retry + manual). See §3.3.
 */
@Module({
  providers: [SourcesService],
  exports: [SourcesService],
})
export class SourcesModule {}
