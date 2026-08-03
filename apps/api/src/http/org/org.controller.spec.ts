import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import 'reflect-metadata';
import { startPostGis, stopPostGis, getTestDb } from '@lastro/db';
import { DB, DbModule } from '@lastro/core';
import { OrgModule } from './org.module';

/**
 * OrgController integration tests (AC-3.1, AC-3.2, AC-3.3).
 *
 * Uses a real PostGIS container spun up by testcontainers. Three HTTP routes
 * are exercised via Fastify's inject() — no open network port is needed:
 *
 *   POST /orgs   — create organisation (201, 409 on duplicate CNPJ)
 *   GET  /orgs   — list organisations (200, array)
 *   GET  /orgs/:orgId — get single org by UUID (200, 404)
 *
 * Container isolation: unique CNPJ values prevent cross-test conflicts without
 * needing to truncate the table between tests.
 */

let app: NestFastifyApplication;
let teardown: (() => Promise<void>) | undefined;

beforeAll(async () => {
  const dbUrl = await startPostGis();
  const db = getTestDb(dbUrl);

  const module: TestingModule = await Test.createTestingModule({
    imports: [DbModule, OrgModule],
  })
    .overrideProvider(DB)
    .useValue(db)
    .compile();

  app = module.createNestApplication<NestFastifyApplication>(
    new FastifyAdapter(),
  );
  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  teardown = stopPostGis;
});

afterAll(async () => {
  await app?.close();
  await teardown?.();
});

// Convenience: typed inject helper.
function inject(method: string, url: string, payload?: unknown) {
  return app.getHttpAdapter().getInstance().inject({
    method,
    url,
    ...(payload
      ? {
          headers: { 'content-type': 'application/json' },
          payload,
        }
      : {}),
  });
}

// Unique CNPJ generator — avoids collisions across tests sharing one container.
let cnpjCounter = 0;
function nextCnpj(): string {
  return String(++cnpjCounter).padStart(14, '0');
}

// ---------------------------------------------------------------------------
// POST /orgs — AC-3.1
// ---------------------------------------------------------------------------

describe('POST /orgs', () => {
  it('creates an organisation and returns 201 with all fields (AC-3.1)', async () => {
    const res = await inject('POST', '/orgs', {
      legalName: 'ACME Cafés Exportadora Ltda',
      tradeName: 'ACME Coffee',
      cnpj: nextCnpj(),
      orgType: 'exportador',
      country: 'BR',
      locale: 'pt-BR',
    });

    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(body.legalName).toBe('ACME Cafés Exportadora Ltda');
    expect(body.tradeName).toBe('ACME Coffee');
    expect(body.orgType).toBe('exportador');
    expect(body.country).toBe('BR');
    expect(body.createdAt).toBeTruthy();
  });

  it('defaults country to BR and locale to pt-BR when omitted', async () => {
    const res = await inject('POST', '/orgs', {
      legalName: 'Minimal Org',
      orgType: 'outro',
    });

    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.country).toBe('BR');
    expect(body.locale).toBe('pt-BR');
  });

  it('returns 409 on duplicate CNPJ (AC-3.1)', async () => {
    const cnpj = nextCnpj();

    await inject('POST', '/orgs', {
      legalName: 'Dup A',
      cnpj,
      orgType: 'trader',
    });

    const res = await inject('POST', '/orgs', {
      legalName: 'Dup B',
      cnpj,
      orgType: 'trader',
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().message).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// GET /orgs — AC-3.2
// ---------------------------------------------------------------------------

describe('GET /orgs', () => {
  it('returns 200 with an array (AC-3.2)', async () => {
    const res = await inject('GET', '/orgs');
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.json())).toBe(true);
  });

  it('includes a previously created org in the list (AC-3.2)', async () => {
    const cnpj = nextCnpj();
    await inject('POST', '/orgs', {
      legalName: 'List Test Org',
      cnpj,
      orgType: 'cooperativa',
    });

    const res = await inject('GET', '/orgs');
    const orgs: Array<{ cnpj: string }> = res.json();
    expect(orgs.some((o) => o.cnpj === cnpj)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// GET /orgs/:orgId — AC-3.3
// ---------------------------------------------------------------------------

describe('GET /orgs/:orgId', () => {
  it('returns the org for a valid UUID (AC-3.3)', async () => {
    const cnpj = nextCnpj();
    const create = await inject('POST', '/orgs', {
      legalName: 'Get By ID Org',
      cnpj,
      orgType: 'importador_ue',
    });
    const { id } = create.json<{ id: string }>();

    const res = await inject('GET', `/orgs/${id}`);
    expect(res.statusCode).toBe(200);
    expect(res.json().id).toBe(id);
    expect(res.json().legalName).toBe('Get By ID Org');
  });

  it('returns 404 for a non-existent UUID (AC-3.3)', async () => {
    const res = await inject('GET', '/orgs/00000000-0000-0000-0000-000000000000');
    expect(res.statusCode).toBe(404);
  });
});
