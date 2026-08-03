import { Module } from '@nestjs/common';
import { IngestService } from './ingest.service.js';

/**
 * `IngestModule` — Stage 1 (§4.1).
 *
 * Accepts multipart file uploads (Shapefile, GeoPackage, KML/KMZ, GeoJSON,
 * DXF, CSV lat/lon). Calls `ogr2ogr` as a subprocess for format normalisation,
 * then hands validated geometries to `GeometryModule` for repair and indexing.
 */
@Module({
  providers: [IngestService],
  exports: [IngestService],
})
export class IngestModule {}
