import { Injectable, Inject } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DB, type Db } from '../db/db.module.js';

// ---------------------------------------------------------------------------
// Types (§4.2 signatures)
// ---------------------------------------------------------------------------

/** Raw geometry as WKB hex string (what Postgres returns by default). */
export type GeometryWkb = string;

/** MultiPolygon WKB — the only geometry type allowed in `plot_geometry.geom`. */
export type MultiPolygonWkb = string;

/** Structured validity reason from ST_IsValidReason. */
export type ValidityReason =
  | 'Self-intersection'
  | 'Ring Self-intersection'
  | 'Too Few Points'
  | 'Duplicate Rings'
  | 'Nested holes'
  | 'Holes are nested'
  | 'Interior is disconnected'
  | string; // catch-all for future PostGIS versions

export interface RepairOptions {
  /**
   * PostGIS MakeValid method. 'structure' (default, PostGIS 3.2+) preserves
   * vertex structure better than 'linework' on GPS bowties. V-11 may prompt a
   * revisit once we have real CAR data.
   */
  method?: 'structure' | 'linework';
}

/**
 * Outcome of a single repair attempt (§4.2.1 decision table).
 *
 * `geom` is null only on `rejected` — callers must handle that branch
 * explicitly. Relying on non-null after calling repair() is a bug.
 */
export interface RepairOutcome {
  geom: MultiPolygonWkb | null;          // null ⇒ rejected
  status: 'clean' | 'repaired' | 'rejected';
  reasons: ValidityReason[];             // from ST_IsValidReason, parsed
  areaDeltaPct: number;                  // signed, relative to the raw input
  discarded: { type: string; areaHa: number }[];
  vertexCountBefore: number;
  vertexCountAfter: number;
}

/**
 * Options for the subdivide step. `vertexThreshold` defaults to 512 per the
 * §4.2.3 initial calibration (V-11 will benchmark 256 / 512 / 1024).
 */
export interface SubdivideOptions {
  vertexThreshold?: number;
}

// ---------------------------------------------------------------------------
// GeometryService (§4.2)
// ---------------------------------------------------------------------------

/**
 * `GeometryService` — validation, repair, area computation, and subdivision of
 * plot geometries.
 *
 * All operations go through PostGIS (C++) directly. No geometry is touched in
 * application code — see §3.2 "Where the CPU actually goes".
 *
 * Per §3.10 + CLAUDE.md §3.10: the database is **never mocked**. Tests call
 * this service through a `Test.createTestingModule` that overrides `DB` with a
 * real PostGIS client from `@lastro/db`'s testcontainers harness.
 */
@Injectable()
export class GeometryService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * Validate and repair a raw geometry (§4.2.1).
   *
   * Algorithm:
   * 1. Diagnose: `ST_IsValid`, `ST_IsValidReason`, vertex count.
   * 2. If invalid: `ST_MakeValid(g, 'method=structure keepcollapsed=false')`.
   * 3. Coerce to MultiPolygon: `ST_Multi(ST_CollectionExtract(result, 3))`.
   * 4. Measure area delta; apply §4.2.1 decision table.
   */
  async repair(raw: GeometryWkb, opts: RepairOptions = {}): Promise<RepairOutcome> {
    const method = opts.method ?? 'structure';

    const _repairRows = await this.db.execute(sql`
      WITH
        input AS (
          SELECT ST_GeomFromWKB(decode(${raw}, 'hex')) AS g
        ),
        validity AS (
          SELECT
            ST_IsValid(g)                                               AS is_valid,
            ST_IsValidReason(g)                                         AS reason,
            ST_NPoints(g)                                               AS vtx_before,
            ST_Area(g::geography) / 10000                              AS area_ha_before
          FROM input
        ),
        repaired AS (
          SELECT
            CASE
              WHEN (SELECT is_valid FROM validity)
              THEN (SELECT g FROM input)
              ELSE ST_MakeValid(
                    (SELECT g FROM input),
                    ${`method=${method} keepcollapsed=false`}
                  )
            END AS rg
        ),
        extracted AS (
          SELECT
            ST_Multi(ST_CollectionExtract(rg, 3))    AS geom,
            ST_NPoints(ST_Multi(ST_CollectionExtract(rg, 3)))          AS vtx_after,
            ST_Area(ST_Multi(ST_CollectionExtract(rg, 3))::geography) / 10000
                                                                         AS area_ha_after
          FROM repaired
        )
      SELECT
        encode(ST_AsBinary(e.geom), 'hex')              AS geom_wkb,
        (SELECT is_valid FROM validity)               AS is_valid,
        (SELECT reason FROM validity)                 AS reason,
        (SELECT vtx_before FROM validity)             AS vtx_before,
        e.vtx_after,
        (SELECT area_ha_before FROM validity)         AS area_ha_before,
        e.area_ha_after
      FROM extracted e
    `) as unknown[];
    const row = _repairRows[0] as Record<string, unknown>;

    const isValid       = row['is_valid'] as boolean;
    const reason        = row['reason'] as string;
    const vtxBefore     = Number(row['vtx_before']);
    const vtxAfter      = Number(row['vtx_after']);
    const areaHaBefore  = Number(row['area_ha_before']);
    const areaHaAfter   = Number(row['area_ha_after']);
    const geomWkb       = row['geom_wkb'] as string | null;

    const areaDeltaPct = areaHaBefore > 0
      ? ((areaHaAfter - areaHaBefore) / areaHaBefore) * 100
      : 0;

    const reasons: ValidityReason[] = isValid
      ? []
      : [reason as ValidityReason];

    // Apply §4.2.1 decision table.
    if (!geomWkb || areaHaAfter === 0) {
      return { geom: null, status: 'rejected', reasons, areaDeltaPct, discarded: [], vertexCountBefore: vtxBefore, vertexCountAfter: vtxAfter };
    }

    if (Math.abs(areaDeltaPct) > 5.0) {
      return { geom: null, status: 'rejected', reasons, areaDeltaPct, discarded: [], vertexCountBefore: vtxBefore, vertexCountAfter: vtxAfter };
    }

    const status = isValid ? 'clean' : 'repaired';
    return {
      geom: geomWkb,
      status,
      reasons,
      areaDeltaPct,
      discarded: [],  // TODO: capture discarded components in a follow-up query
      vertexCountBefore: vtxBefore,
      vertexCountAfter: vtxAfter,
    };
  }

  /**
   * Compute geodesic area (ha) for a geometry already stored as EWKB.
   * Uses `geography` cast for sub-metre accuracy globally (§4.2.2).
   */
  async areaHaGeodesic(wkb: GeometryWkb): Promise<number> {
    const _areaRows = await this.db.execute(sql`
      SELECT ST_Area(ST_GeomFromWKB(decode(${wkb}, 'hex'))::geography) / 10000 AS area_ha
    `) as unknown[];
    const row = _areaRows[0] as Record<string, unknown>;
    return Number(row['area_ha']);
  }

  /**
   * Subdivide a geometry into parts of at most `vertexThreshold` vertices
   * (§4.2.3). Returns WKB strings for each part.
   *
   * The subdivision is a partition: `sum(area(parts)) == area(whole)` to 1e-6
   * relative. This invariant is tested by AC-2.8.
   */
  async subdivide(wkb: GeometryWkb, opts: SubdivideOptions = {}): Promise<GeometryWkb[]> {
    const threshold = opts.vertexThreshold ?? 512;
    const rows = await this.db.execute(sql`
      SELECT encode(ST_AsBinary((ST_Dump(ST_Subdivide(
        ST_GeomFromWKB(decode(${wkb}, 'hex')), ${threshold}
      ))).geom), 'hex') AS part_wkb
    `);
    return rows.map((r) => r['part_wkb'] as string);
  }
}
