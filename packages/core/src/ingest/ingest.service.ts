import { Injectable, Inject } from '@nestjs/common';
import { DB, type Db } from '../db/db.module.js';

export type IngestFormat = 'ESRI Shapefile' | 'GPKG' | 'KML' | 'GeoJSON' | 'DXF' | 'CSV';

export interface IngestOutcome {
  featuresAccepted: number;
  featuresRejected: number;
  format: IngestFormat;
  warnings: string[];
}

/**
 * `IngestService` — Stage 1 (§4.1).
 *
 * TODO: invoke `ogr2ogr`, run each feature through GeometryService.repair(),
 * write to `plot_geometry`, emit `audit_event`.
 */
@Injectable()
export class IngestService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async ingestFile(
    _plotId: string,
    _filePath: string,
    _format?: IngestFormat,
  ): Promise<IngestOutcome> {
    throw new Error('IngestService.ingestFile not yet implemented');
  }
}
