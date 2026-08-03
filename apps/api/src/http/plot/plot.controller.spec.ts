import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import 'reflect-metadata';
import { startPostGis, stopPostGis, getTestDb } from '@lastro/db';
import { DB, DbModule } from '@lastro/core';
import { sql } from 'drizzle-orm';
import { PlotModule } from './plot.module';

/**
 * PlotController integration tests (§4.1 plot CRUD).
 *
 * The test creates an org and property directly via SQL in beforeAll so that
 * PlotModule can be tested in isolation from OrgModule and PropertyModule.
 */

let app: NestFastifyApplication;
let orgId: string;
let propertyId: string;
let teardown: (() => Promise<void>) | undefined;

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
  const db = getTestDb(dbUrl);

  const module: TestingModule = await Test.createTestingModule({
    imports: [DbModule, PlotModule],
  })
    .overrideProvider(DB)
    .useValue(db)
    .compile();

  app = module.createNestApplication<NestFastifyApplication>(
    new FastifyAdapter(),
  );
  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  // Seed: org → property directly via SQL.
  const orgRows = await db.execute(sql`
    INSERT INTO organization (legal_name, org_type, country)
    VALUES ('Plot Test Org', 'exportador', 'BR')
    RETURNING id
  `) as unknown[];
  orgId = (orgRows[0] as Record<string, unknown>)['id'] as string;

  const propRows = await db.execute(sql`
    INSERT INTO property (org_id, name)
    VALUES (${orgId}::uuid, 'Plot Test Farm')
    RETURNING id
  `) as unknown[];
  propertyId = (propRows[0] as Record<string, unknown>)['id'] as string;

  teardown = stopPostGis;
});

afterAll(async () => {
  await app?.close();
  await teardown?.();
});

// ---------------------------------------------------------------------------
// POST /orgs/:orgId/properties/:propertyId/plots
// ---------------------------------------------------------------------------

describe('POST /orgs/:orgId/properties/:propertyId/plots', () => {
  it('creates a plot and returns 201 with all fields', async () => {
    const res = await inject(
      'POST',
      `/orgs/${orgId}/properties/${propertyId}/plots`,
      { name: 'Talhão 1', commodity: 'coffee' },
    );

    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(body.orgId).toBe(orgId);
    expect(body.propertyId).toBe(propertyId);
    expect(body.name).toBe('Talhão 1');
    expect(body.commodity).toBe('coffee');
    expect(body.createdAt).toBeTruthy();
  });

  it('returns 404 when property does not exist', async () => {
    const res = await inject(
      'POST',
      `/orgs/${orgId}/properties/00000000-0000-0000-0000-000000000000/plots`,
      { name: 'Ghost Plot', commodity: 'cocoa' },
    );
    expect(res.statusCode).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// GET /orgs/:orgId/properties/:propertyId/plots
// ---------------------------------------------------------------------------

describe('GET /orgs/:orgId/properties/:propertyId/plots', () => {
  it('returns 200 with an array', async () => {
    const res = await inject(
      'GET',
      `/orgs/${orgId}/properties/${propertyId}/plots`,
    );
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.json())).toBe(true);
  });

  it('includes a previously created plot', async () => {
    await inject('POST', `/orgs/${orgId}/properties/${propertyId}/plots`, {
      name: 'List Test Plot',
      commodity: 'soy',
    });

    const res = await inject(
      'GET',
      `/orgs/${orgId}/properties/${propertyId}/plots`,
    );
    const plots: Array<{ name: string }> = res.json();
    expect(plots.some((p) => p.name === 'List Test Plot')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// GET /orgs/:orgId/properties/:propertyId/plots/:plotId
// ---------------------------------------------------------------------------

describe('GET /orgs/:orgId/properties/:propertyId/plots/:plotId', () => {
  it('returns 200 for a valid plot', async () => {
    const create = await inject(
      'POST',
      `/orgs/${orgId}/properties/${propertyId}/plots`,
      { name: 'Get By ID Plot', commodity: 'cocoa' },
    );
    const { id } = create.json<{ id: string }>();

    const res = await inject(
      'GET',
      `/orgs/${orgId}/properties/${propertyId}/plots/${id}`,
    );
    expect(res.statusCode).toBe(200);
    expect(res.json().id).toBe(id);
    expect(res.json().commodity).toBe('cocoa');
  });

  it('returns 404 for a non-existent plot UUID', async () => {
    const res = await inject(
      'GET',
      `/orgs/${orgId}/properties/${propertyId}/plots/00000000-0000-0000-0000-000000000000`,
    );
    expect(res.statusCode).toBe(404);
  });
});
