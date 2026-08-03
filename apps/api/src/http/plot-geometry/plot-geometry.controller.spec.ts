import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import 'reflect-metadata';
import { sql } from 'drizzle-orm';
import { startPostGis, stopPostGis, getTestDb } from '@lastro/db';
import { DB, DbModule } from '@lastro/core';
import { PlotGeometryModule } from './plot-geometry.module';

/**
 * PlotGeometryController integration tests (§4.2 API entry point).
 *
 * Uses a real PostGIS container and the real `GeometryService` from
 * `packages/core`. This proves the API HTTP pipeline can accept GeoJSON,
 * call the repair pipeline, write `plot_geometry`, write subdivision rows, and
 * read the latest active version back.
 */

let app: NestFastifyApplication;
let db: ReturnType<typeof getTestDb>;
let orgId: string;
let propertyId: string;
let plotId: string;
let teardown: (() => Promise<void>) | undefined;

const squareGeometry = {
  type: 'Polygon' as const,
  coordinates: [
    [
      [-47.0, -23.0],
      [-46.99, -23.0],
      [-46.99, -22.99],
      [-47.0, -22.99],
      [-47.0, -23.0],
    ],
  ],
};

const shiftedSquareGeometry = {
  type: 'Polygon' as const,
  coordinates: [
    [
      [-47.02, -23.02],
      [-47.01, -23.02],
      [-47.01, -23.01],
      [-47.02, -23.01],
      [-47.02, -23.02],
    ],
  ],
};

function inject(method: string, url: string, payload?: unknown) {
  return app.getHttpAdapter().getInstance().inject({
    method,
    url,
    ...(payload
      ? { headers: { 'content-type': 'application/json' }, payload }
      : {}),
  });
}

beforeAll(async () => {
  const dbUrl = await startPostGis();
  db = getTestDb(dbUrl);

  const module: TestingModule = await Test.createTestingModule({
    imports: [DbModule, PlotGeometryModule],
  })
    .overrideProvider(DB)
    .useValue(db)
    .compile();

  app = module.createNestApplication<NestFastifyApplication>(
    new FastifyAdapter(),
  );
  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  const orgRows = await db.execute(sql`
    INSERT INTO organization (legal_name, org_type, country)
    VALUES ('Plot Geometry Test Org', 'exportador', 'BR')
    RETURNING id
  `) as unknown[];
  orgId = (orgRows[0] as Record<string, unknown>)['id'] as string;

  const propertyRows = await db.execute(sql`
    INSERT INTO property (org_id, name)
    VALUES (${orgId}::uuid, 'Geometry Test Farm')
    RETURNING id
  `) as unknown[];
  propertyId = (propertyRows[0] as Record<string, unknown>)['id'] as string;

  const plotRows = await db.execute(sql`
    INSERT INTO plot (org_id, property_id, name, commodity)
    VALUES (${orgId}::uuid, ${propertyId}::uuid, 'Geometry Test Plot', 'coffee')
    RETURNING id
  `) as unknown[];
  plotId = (plotRows[0] as Record<string, unknown>)['id'] as string;

  teardown = stopPostGis;
});

afterAll(async () => {
  await app?.close();
  await teardown?.();
});

// ---------------------------------------------------------------------------
// POST geometries
// ---------------------------------------------------------------------------

describe('POST /orgs/:orgId/properties/:propertyId/plots/:plotId/geometries', () => {
  it('runs §4.2 repair, stores version 1, and writes subdivision rows', async () => {
    const res = await inject(
      'POST',
      `/orgs/${orgId}/properties/${propertyId}/plots/${plotId}/geometries`,
      {
        geometry: squareGeometry,
        sourceCrs: 4326,
        validFrom: '2026-01-01',
      },
    );

    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(body.orgId).toBe(orgId);
    expect(body.plotId).toBe(plotId);
    expect(body.version).toBe(1);
    expect(body.status).toBe('clean');
    expect(body.wasRepaired).toBe(false);
    expect(body.areaHaGeodesic).toBeGreaterThan(0);
    expect(body.vertexCount).toBeGreaterThanOrEqual(5);
    expect(body.validFrom).toBe('2026-01-01');

    const subdivRows = await db.execute(sql`
      SELECT COUNT(*)::int AS count
      FROM plot_geometry_subdiv
      WHERE geometry_id = ${body.id}::uuid
    `) as unknown[];
    expect(Number((subdivRows[0] as Record<string, unknown>)['count'])).toBeGreaterThanOrEqual(1);
  });

  it('increments version number on a second geometry submission', async () => {
    const res = await inject(
      'POST',
      `/orgs/${orgId}/properties/${propertyId}/plots/${plotId}/geometries`,
      { geometry: shiftedSquareGeometry },
    );

    expect(res.statusCode).toBe(201);
    expect(res.json().version).toBe(2);
  });

  it('returns 404 when the plot does not exist', async () => {
    const res = await inject(
      'POST',
      `/orgs/${orgId}/properties/${propertyId}/plots/00000000-0000-0000-0000-000000000000/geometries`,
      { geometry: squareGeometry },
    );

    expect(res.statusCode).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// GET latest geometry
// ---------------------------------------------------------------------------

describe('GET /orgs/:orgId/properties/:propertyId/plots/:plotId/geometries/latest', () => {
  it('returns the latest active geometry version', async () => {
    const res = await inject(
      'GET',
      `/orgs/${orgId}/properties/${propertyId}/plots/${plotId}/geometries/latest`,
    );

    expect(res.statusCode).toBe(200);
    expect(res.json().plotId).toBe(plotId);
    expect(res.json().version).toBe(2);
    expect(res.json().areaHaGeodesic).toBeGreaterThan(0);
  });

  it('returns 404 when the plot does not exist', async () => {
    const res = await inject(
      'GET',
      `/orgs/${orgId}/properties/${propertyId}/plots/00000000-0000-0000-0000-000000000000/geometries/latest`,
    );

    expect(res.statusCode).toBe(404);
  });
});
