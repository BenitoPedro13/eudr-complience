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
import { PropertyModule } from './property.module';

/**
 * PropertyController integration tests (AC-3.4 / §4.1 property CRUD).
 *
 * Container lifecycle: one PostGIS container shared across all describe blocks.
 * Each test uses a fresh org/property created inline to avoid cross-test state.
 */

let app: NestFastifyApplication;
let orgId: string;           // created once in beforeAll; reused across tests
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
    imports: [DbModule, PropertyModule],
  })
    .overrideProvider(DB)
    .useValue(db)
    .compile();

  app = module.createNestApplication<NestFastifyApplication>(
    new FastifyAdapter(),
  );
  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  // Seed org directly via SQL — PropertyModule tests don't import OrgModule.
  const orgRows = await db.execute(sql`
    INSERT INTO organization (legal_name, org_type, country)
    VALUES ('Property Test Org', 'exportador', 'BR')
    RETURNING id
  `) as unknown[];
  orgId = (orgRows[0] as Record<string, unknown>)['id'] as string;

  teardown = stopPostGis;
});

afterAll(async () => {
  await app?.close();
  await teardown?.();
});

// ---------------------------------------------------------------------------
// POST /orgs/:orgId/properties
// ---------------------------------------------------------------------------

describe('POST /orgs/:orgId/properties', () => {
  it('creates a property and returns 201 with all fields', async () => {
    const res = await inject('POST', `/orgs/${orgId}/properties`, {
      name: 'Fazenda Boa Vista',
      carCode: 'SP-3505203-1234567890ABCD',
      municipioIbge: '3505203',
      uf: 'SP',
    });

    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(body.orgId).toBe(orgId);
    expect(body.name).toBe('Fazenda Boa Vista');
    expect(body.carCode).toBe('SP-3505203-1234567890ABCD');
    expect(body.municipioIbge).toBe('3505203');
    expect(body.uf).toBe('SP');
    expect(body.producerId).toBeNull();
    expect(body.createdAt).toBeTruthy();
  });

  it('creates a minimal property (no optional fields) and returns 201', async () => {
    const res = await inject('POST', `/orgs/${orgId}/properties`, {
      name: 'Fazenda Minimal',
    });

    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.name).toBe('Fazenda Minimal');
    expect(body.carCode).toBeNull();
  });

  it('returns 404 when org does not exist', async () => {
    const res = await inject(
      'POST',
      '/orgs/00000000-0000-0000-0000-000000000000/properties',
      { name: 'Ghost Farm' },
    );
    expect(res.statusCode).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// GET /orgs/:orgId/properties
// ---------------------------------------------------------------------------

describe('GET /orgs/:orgId/properties', () => {
  it('returns 200 with an array', async () => {
    const res = await inject('GET', `/orgs/${orgId}/properties`);
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.json())).toBe(true);
  });

  it('includes a previously created property', async () => {
    await inject('POST', `/orgs/${orgId}/properties`, {
      name: 'List Test Farm',
    });
    const res = await inject('GET', `/orgs/${orgId}/properties`);
    const props: Array<{ name: string }> = res.json();
    expect(props.some((p) => p.name === 'List Test Farm')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// GET /orgs/:orgId/properties/:propertyId
// ---------------------------------------------------------------------------

describe('GET /orgs/:orgId/properties/:propertyId', () => {
  it('returns 200 for a valid property', async () => {
    const create = await inject('POST', `/orgs/${orgId}/properties`, {
      name: 'Get By ID Farm',
    });
    const { id } = create.json<{ id: string }>();

    const res = await inject('GET', `/orgs/${orgId}/properties/${id}`);
    expect(res.statusCode).toBe(200);
    expect(res.json().id).toBe(id);
    expect(res.json().name).toBe('Get By ID Farm');
  });

  it('returns 404 for a non-existent UUID', async () => {
    const res = await inject(
      'GET',
      `/orgs/${orgId}/properties/00000000-0000-0000-0000-000000000000`,
    );
    expect(res.statusCode).toBe(404);
  });
});
