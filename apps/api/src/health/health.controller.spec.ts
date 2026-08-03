import { Test, TestingModule } from '@nestjs/testing';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HealthController } from './health.controller';

describe('HealthController (D-18 spike — Vitest + Nest decorator metadata)', () => {
  it("resolves the controller through Nest's DI container", async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
    }).compile();

    const controller = module.get(HealthController);
    expect(controller).toBeInstanceOf(HealthController);
  });

  // tsRestHandler() is the identity function — `{ getHealth: impl }` in, same
  // object out. The actual request/response wiring (Zod-validating the
  // request, calling impl[routeKey], setting res.status()) happens inside
  // TsRestHandlerInterceptor, which only runs on a real request through
  // Nest's HTTP pipeline. So calling controller.handler() directly returns
  // the raw implementation map, not a response — this must go through an
  // actual (Fastify-backed) app to exercise what @TsRestHandler does.
  describe('via the real HTTP pipeline (Fastify inject, no open port)', () => {
    let app: NestFastifyApplication;

    beforeAll(async () => {
      const module: TestingModule = await Test.createTestingModule({
        controllers: [HealthController],
      }).compile();

      app = module.createNestApplication<NestFastifyApplication>(
        new FastifyAdapter(),
      );
      await app.init();
      await app.getHttpAdapter().getInstance().ready();
    });

    afterAll(async () => {
      await app?.close();
    });

    it('returns a 200 with an ok status', async () => {
      const response = await app
        .getHttpAdapter()
        .getInstance()
        .inject({ method: 'GET', url: '/health' });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ status: 'ok' });
    });
  });
});
