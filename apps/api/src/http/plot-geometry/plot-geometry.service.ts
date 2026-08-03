import { Injectable, Inject } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DB, GeometryService } from '@lastro/core';

type SqlExecutor = { execute(query: unknown): Promise<unknown[]> };
import type { AddPlotGeometry, PlotGeometry } from '@lastro/contracts';

/**
 * `PlotGeometryService` — §4.2 geometry pipeline entry point.
 *
 * This service bridges the HTTP layer and `GeometryService` from
 * `packages/core`. Its responsibilities:
 *
 * 1. Convert GeoJSON → WKB hex via PostGIS (`ST_GeomFromGeoJSON`).
 * 2. Call `GeometryService.repair()` to validate/repair and measure area.
 * 3. If rejected, return the outcome without writing to the DB.
 * 4. Compute the next version number for the plot.
 * 5. Write one `plot_geometry` row.
 * 6. Write `plot_geometry_subdiv` rows for spatial-index use (§4.2.3).
 *
 * Schema: `public.plot_geometry` / `public.plot_geometry_subdiv` (migration 0000).
 */
@Injectable()
export class PlotGeometryService {
  constructor(
    @Inject(DB) private readonly db: SqlExecutor,
    private readonly geometryService: GeometryService,
  ) {}

  async add(
    orgId: string,
    plotId: string,
    input: AddPlotGeometry,
  ): Promise<{
    outcome: PlotGeometry | null;
    rejected: boolean;
    message?: string;
  }> {
    const geoJsonStr = JSON.stringify(input.geometry);
    const sourceCrs = input.sourceCrs ?? 4326;

    // Convert GeoJSON to WKB, reprojecting to EPSG:4326 when needed.
    const wkbRows = await this.db.execute(sql`
      SELECT encode(
        ST_AsBinary(
          CASE
            WHEN ${sourceCrs} = 4326 THEN
              ST_SetSRID(ST_GeomFromGeoJSON(${geoJsonStr}), 4326)
            ELSE
              ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(${geoJsonStr}), ${sourceCrs}), 4326)
          END
        ),
        'hex'
      ) AS wkb
    `);
    const wkb = (wkbRows[0] as Record<string, unknown>)['wkb'] as string | null;

    if (!wkb) {
      return {
        outcome: null,
        rejected: true,
        message: 'PostGIS could not parse the supplied GeoJSON geometry',
      };
    }

    const repair = await this.geometryService.repair(wkb);
    if (repair.status === 'rejected' || !repair.geom) {
      return {
        outcome: null,
        rejected: true,
        message: `Geometry rejected by §4.2 pipeline: areaDeltaPct=${repair.areaDeltaPct.toFixed(2)}%, reasons=[${repair.reasons.join(', ')}]`,
      };
    }

    const versionRows = await this.db.execute(sql`
      SELECT COALESCE(MAX(version), 0) + 1 AS next_version
      FROM plot_geometry
      WHERE plot_id = ${plotId}::uuid
    `);
    const version = Number(
      (versionRows[0] as Record<string, unknown>)['next_version'],
    );

    const validFrom = input.validFrom ?? new Date().toISOString().slice(0, 10);
    const wasRepaired = repair.status === 'repaired';

    // Enforce the DB's one-active-geometry-per-plot-per-instant invariant.
    // When a newer geometry version is submitted, close the previous open-ended
    // active range at the new version's valid_from date.
    await this.db.execute(sql`
      UPDATE plot_geometry
      SET valid_to = ${validFrom}::date
      WHERE plot_id = ${plotId}::uuid
        AND org_id = ${orgId}::uuid
        AND status = 'active'
        AND valid_to IS NULL
        AND valid_from < ${validFrom}::date
    `);

    const repairLog = JSON.stringify([
      {
        status: repair.status,
        areaDeltaPct: repair.areaDeltaPct,
        reasons: repair.reasons,
        discarded: repair.discarded,
        vertexCountBefore: repair.vertexCountBefore,
        vertexCountAfter: repair.vertexCountAfter,
      },
    ]);

    const insertRows = await this.db.execute(sql`
      INSERT INTO plot_geometry (
        org_id, plot_id, version,
        geom, raw_geom,
        representation, source, source_crs,
        vertex_count, was_repaired, repair_area_delta_pct,
        repair_log, valid_from
      )
      VALUES (
        ${orgId}::uuid,
        ${plotId}::uuid,
        ${version},
        ST_Multi(ST_CollectionExtract(ST_GeomFromWKB(decode(${repair.geom}, 'hex'), 4326), 3)),
        ST_GeomFromWKB(decode(${wkb}, 'hex'), 4326),
        'polygon',
        'user_upload'::geometry_source,
        ${sourceCrs},
        ${repair.vertexCountAfter},
        ${wasRepaired},
        ${repair.areaDeltaPct},
        ${repairLog}::jsonb,
        ${validFrom}::date
      )
      RETURNING
        id::text,
        org_id::text          AS "orgId",
        plot_id::text         AS "plotId",
        version,
        status,
        was_repaired          AS "wasRepaired",
        repair_area_delta_pct AS "repairAreaDeltaPct",
        area_ha_geodesic      AS "areaHaGeodesic",
        vertex_count          AS "vertexCount",
        representation,
        source,
        source_crs            AS "sourceCrs",
        valid_from::text      AS "validFrom",
        recorded_at::text     AS "recordedAt"
    `);
    const row = insertRows[0] as Record<string, unknown>;
    const geometryId = row['id'] as string;

    // Subdivision table schema is (geometry_id, part_no, geom). Keep the base
    // geometry row as the source of truth and derive parts from it in SQL.
    await this.db.execute(sql`
      INSERT INTO plot_geometry_subdiv (geometry_id, part_no, geom)
      SELECT
        ${geometryId}::uuid,
        row_number() OVER ()::int AS part_no,
        dumped.geom::geometry(Polygon, 4326) AS geom
      FROM (
        SELECT (ST_Dump(ST_Subdivide(geom, 512))).geom AS geom
        FROM plot_geometry
        WHERE id = ${geometryId}::uuid
      ) dumped
      WHERE GeometryType(dumped.geom) = 'POLYGON'
    `);

    return {
      outcome: this.toApi(row, wasRepaired ? 'repaired' : 'clean'),
      rejected: false,
    };
  }

  async getLatest(orgId: string, plotId: string): Promise<PlotGeometry | null> {
    const rows = await this.db.execute(sql`
      SELECT
        id::text,
        org_id::text          AS "orgId",
        plot_id::text         AS "plotId",
        version,
        status,
        was_repaired          AS "wasRepaired",
        repair_area_delta_pct AS "repairAreaDeltaPct",
        area_ha_geodesic      AS "areaHaGeodesic",
        vertex_count          AS "vertexCount",
        representation,
        source,
        source_crs            AS "sourceCrs",
        valid_from::text      AS "validFrom",
        recorded_at::text     AS "recordedAt"
      FROM plot_geometry
      WHERE plot_id = ${plotId}::uuid
        AND org_id = ${orgId}::uuid
        AND status = 'active'
        AND superseded_by IS NULL
      ORDER BY version DESC
      LIMIT 1
    `);

    if (!rows[0]) return null;
    const row = rows[0] as Record<string, unknown>;
    return this.toApi(row, row['wasRepaired'] ? 'repaired' : 'clean');
  }

  async plotExists(
    orgId: string,
    propertyId: string,
    plotId: string,
  ): Promise<boolean> {
    const rows = await this.db.execute(sql`
      SELECT 1 FROM plot
      WHERE id = ${plotId}::uuid
        AND property_id = ${propertyId}::uuid
        AND org_id = ${orgId}::uuid
        AND deleted_at IS NULL
    `);
    return rows.length > 0;
  }

  private toApi(
    row: Record<string, unknown>,
    repairStatus: 'clean' | 'repaired',
  ): PlotGeometry {
    return {
      id: row['id'] as string,
      orgId: row['orgId'] as string,
      plotId: row['plotId'] as string,
      version: Number(row['version']),
      status: repairStatus,
      wasRepaired: row['wasRepaired'] as boolean,
      repairAreaDeltaPct:
        row['repairAreaDeltaPct'] != null
          ? Number(row['repairAreaDeltaPct'])
          : null,
      areaHaGeodesic:
        row['areaHaGeodesic'] != null ? Number(row['areaHaGeodesic']) : null,
      vertexCount: Number(row['vertexCount']),
      representation: row['representation'] as string,
      source: row['source'] as string,
      sourceCrs: Number(row['sourceCrs']),
      validFrom: row['validFrom'] as string,
      recordedAt: row['recordedAt'] as string,
    };
  }
}
