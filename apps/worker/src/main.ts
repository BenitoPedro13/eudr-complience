import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { parseEnv } from '@lastro/config/env';
import { AppModule } from './app.module';
import { ToolchainVersionService } from './gdal/toolchain-version.service';

async function bootstrap() {
  const logger = new Logger('bootstrap');

  // Fail before doing any work if configuration is wrong. This matters more
  // here than in apps/api: a worker that dies partway through an analysis run
  // leaves partial state behind, and this system's output is legal evidence.
  const env = parseEnv();

  const app = await NestFactory.createApplicationContext(AppModule);

  // §3.2 puts the heavy lifting in GDAL subprocesses writing large temp files.
  // A container killed mid-ogr2ogr with no shutdown hook orphans both the temp
  // files and the in-flight graphile-worker job, so the drain path is
  // established now, before there is a job loop to drain.
  app.enableShutdownHooks();

  const toolchain = app.get(ToolchainVersionService);
  const versions = await toolchain.run();

  logger.log(
    `toolchain captured at ${versions.capturedAt} (${env.NODE_ENV}); ` +
      `D-06 spike complete, worker context closing.`,
  );

  await app.close();
}
void bootstrap();
