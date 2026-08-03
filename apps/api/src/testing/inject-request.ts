import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Response } from 'light-my-request';

type TestResponse = Omit<Response, 'json'> & {
  json<T = Record<string, unknown>>(): T;
};

export type TestHttpMethod = 'GET' | 'POST';

/**
 * Keep Fastify's transitive injection types explicit at the test boundary.
 * The default `Response.json()` type is `any`, which defeats type-aware linting.
 */
export function injectRequest(
  app: NestFastifyApplication,
  method: TestHttpMethod,
  url: string,
  payload?: unknown,
): Promise<TestResponse> {
  const instance = app.getHttpAdapter().getInstance();

  return instance.inject({
    method,
    url,
    ...(payload
      ? { headers: { 'content-type': 'application/json' }, payload }
      : {}),
  });
}
