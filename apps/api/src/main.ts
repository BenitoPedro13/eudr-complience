import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import helmet from '@fastify/helmet';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { parseEnv } from '@lastro/config/env';
import { AppModule } from './app.module';

async function bootstrap() {
  // Parse BEFORE NestFactory: invalid configuration must fail before a port is
  // bound or a connection pool is opened, not midway through serving requests.
  const env = parseEnv();

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter(),
  );

  await app.register(helmet);

  // Railway restarts and redeploys make SIGTERM routine. Without this, Nest's
  // onModuleDestroy/onApplicationShutdown hooks never run, so in-flight work
  // gets no chance to drain.
  app.enableShutdownHooks();

  await app.listen(env.PORT, '0.0.0.0');

  new Logger('bootstrap').log(
    `apps/api listening on ${env.PORT} (${env.NODE_ENV})`,
  );
}
void bootstrap();
