import { Injectable, Inject } from '@nestjs/common';
import { DB, type Db } from '../db/db.module.js';

export type DataSourceCode =
  | 'prodes_amazonia'
  | 'prodes_cerrado'
  | 'mapbiomas_brasil'
  | 'mapbiomas_alerta'
  | 'deter_amazonia'
  | 'deter_cerrado'
  | 'cnuc'
  | 'ibama_embargoes'
  | 'car_records';

export interface SourceIngestResult {
  dataSourceCode: DataSourceCode;
  datasetVersionId: bigint;
  remoteLastModified?: Date;
  featuresIngested: number;
  durationMs: number;
}

/**
 * `SourcesService` — reference dataset ingest (§5 data source register).
 *
 * TODO: download from provider endpoint, transform to EPSG:4326 via ogr2ogr,
 * load into ref.* table, create dataset_version row, emit staleness alert.
 */
@Injectable()
export class SourcesService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async ingestSource(
    _code: DataSourceCode,
  ): Promise<SourceIngestResult> {
    throw new Error('SourcesService.ingestSource not yet implemented');
  }

  async checkStaleness(): Promise<{ stale: DataSourceCode[] }> {
    throw new Error('SourcesService.checkStaleness not yet implemented');
  }
}
