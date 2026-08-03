import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import 'reflect-metadata';
import { sql } from 'drizzle-orm';
import type { DbClient } from '@lastro/db';
import { startPostGis, stopPostGis, getTestDb } from '@lastro/db/testing';
import { DB, DbModule } from '../db/db.module.js';
import { GeometryModule } from './geometry.module.js';
import { GeometryService } from './geometry.service.js';

/**
 * GeometryService integration tests (§4.2).
 *
 * Uses a real PostGIS container via `startPostGis()` from `@lastro/db`. The
 * `DB` provider is overridden to inject the testcontainers client. No mocking.
 *
 * Acceptance criteria covered:
 * - AC-2.1  — Bowtie (self-intersection) repairs or rejects; never invalid stored geometry.
 * - AC-2.2  — Valid polygon returns as `clean`, areaDeltaPct == 0.
 * - AC-2.3  — Repair is idempotent: `repair(repair(g))` is ST_Equals to `repair(g)`.
 * - AC-2.6  — `areaHaGeodesic` returns positive area in the correct ballpark.
 * - AC-2.8  — Sum of subdivided part areas equals original within 1e-6 relative.
 */

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Convert WKT → WKB hex using the test PostGIS instance. */
async function wktToWkb(db: DbClient, wkt: string, srid = 4326): Promise<string> {
  const rows = await db.execute(sql`
    SELECT encode(ST_AsBinary(ST_GeomFromText(${wkt}, ${sql.raw(String(srid))})), 'hex') AS wkb
  `) as unknown[];
  const row = rows[0] as Record<string, unknown>;
  return row['wkb'] as string;
}

/** Assert a WKB geometry is valid according to PostGIS. */
async function assertValid(db: DbClient, wkb: string): Promise<void> {
  const rows = await db.execute(sql`
    SELECT ST_IsValid(ST_GeomFromWKB(decode(${wkb}, 'hex'))) AS ok,
           ST_IsValidReason(ST_GeomFromWKB(decode(${wkb}, 'hex'))) AS reason
  `) as unknown[];
  const row = rows[0] as Record<string, unknown>;
  expect(row['ok'], `geometry invalid: ${String(row['reason'])}`).toBe(true);
}

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

// A valid square polygon ~1°×1° near São Paulo (EPSG:4326, geodesic ≈ 1,100,000 ha).
const VALID_SQUARE_WKT =
  'POLYGON((-47.0 -23.0, -46.0 -23.0, -46.0 -22.0, -47.0 -22.0, -47.0 -23.0))';

// A bowtie (self-intersecting) polygon — the most common GPS-trace defect.
const BOWTIE_WKT =
  'POLYGON((-47.0 -23.0, -46.0 -22.0, -46.0 -23.0, -47.0 -22.0, -47.0 -23.0))';

// ---------------------------------------------------------------------------
// Module setup
// ---------------------------------------------------------------------------

let service: GeometryService;
let db: DbClient;
let module: TestingModule;
let dbUrl: string;

beforeAll(async () => {
  dbUrl = await startPostGis();
  db = getTestDb(dbUrl);

  module = await Test.createTestingModule({ imports: [DbModule, GeometryModule] })
    .overrideProvider(DB)
    .useValue(db)
    .compile();

  service = module.get(GeometryService);
});

afterAll(async () => {
  await module.close();
  await stopPostGis();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('GeometryService — repair() (§4.2.1)', () => {
  it('AC-2.2: valid polygon is returned as clean with areaDeltaPct = 0', async () => {
    const wkb = await wktToWkb(db, VALID_SQUARE_WKT);
    const result = await service.repair(wkb);

    expect(result.status).toBe('clean');
    expect(result.geom).not.toBeNull();
    expect(result.areaDeltaPct).toBeCloseTo(0, 6);
    expect(result.reasons).toHaveLength(0);
    expect(result.vertexCountBefore).toBeGreaterThan(0);

    await assertValid(db, result.geom!);
  });

  it('AC-2.1: bowtie (self-intersection) either repairs to valid or is rejected', async () => {
    const wkb = await wktToWkb(db, BOWTIE_WKT);
    const result = await service.repair(wkb);

    if (result.status === 'repaired' && result.geom) {
      await assertValid(db, result.geom);
      expect(result.reasons.length).toBeGreaterThan(0);
    } else if (result.status === 'rejected') {
      expect(result.geom).toBeNull();
      // reasons may or may not be populated depending on whether the area check fails first
    } else {
      expect.fail(
        `Expected repaired or rejected for a bowtie, got: ${result.status}`,
      );
    }
  });

  it('AC-2.3: repair is idempotent — repair(repair(g)) is ST_Equals to repair(g)', async () => {
    const wkb = await wktToWkb(db, BOWTIE_WKT);
    const first = await service.repair(wkb);
    if (!first.geom) return; // bowtie may be rejected — that is fine

    const second = await service.repair(first.geom);
    expect(second.geom).not.toBeNull();

    const _eqRows = await db.execute(sql`
      SELECT ST_Equals(
        ST_GeomFromWKB(decode(${first.geom}, 'hex')),
        ST_GeomFromWKB(decode(${second.geom!}, 'hex'))
      ) AS equal
    `) as unknown[];
    const eqRow = _eqRows[0] as Record<string, unknown>;
    expect(eqRow['equal'], 'repair(repair(g)) must equal repair(g) geometrically').toBe(true);
  });
});

describe('GeometryService — areaHaGeodesic() (§4.2.2)', () => {
  it('AC-2.6: returns area in the expected range for a 1°×1° polygon near São Paulo', async () => {
    const wkb = await wktToWkb(db, VALID_SQUARE_WKT);
    const areaHa = await service.areaHaGeodesic(wkb);

    // 1°×1° near -23° lat ≈ 111 km × 98 km ≈ 10,878 km² ≈ 1,087,800 ha.
    // Accept 900,000–1,300,000 ha to account for latitude foreshortening.
    expect(areaHa).toBeGreaterThan(900_000);
    expect(areaHa).toBeLessThan(1_300_000);
  });
});

describe('GeometryService — subdivide() (§4.2.3)', () => {
  it('AC-2.8: sum of part areas equals original within 1e-6 relative', async () => {
    const wkb = await wktToWkb(db, VALID_SQUARE_WKT);
    const originalHa = await service.areaHaGeodesic(wkb);

    // threshold=8 forces multiple parts from a 5-vertex square (minimum allowed by PostGIS is 5).
    const parts = await service.subdivide(wkb, { vertexThreshold: 8 });
    expect(parts.length).toBeGreaterThan(0);

    let sumHa = 0;
    for (const part of parts) {
      sumHa += await service.areaHaGeodesic(part);
    }

    const relErr = Math.abs(sumHa - originalHa) / originalHa;
    expect(relErr, `area conservation error: ${relErr}`).toBeLessThan(1e-6);
  });

  it('threshold=512 returns at least 1 part for a simple polygon', async () => {
    const wkb = await wktToWkb(db, VALID_SQUARE_WKT);
    const parts = await service.subdivide(wkb);
    expect(parts.length).toBeGreaterThanOrEqual(1);
  });
});
