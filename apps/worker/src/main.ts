import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import { ToolchainVersionService } from './gdal/toolchain-version.service';

async function bootstrap() {
  const logger = new Logger('bootstrap');
  const app = await NestFactory.createApplicationContext(AppModule);

  const toolchain = app.get(ToolchainVersionService);
  await toolchain.run();

  await app.close();
  logger.log('D-06 spike complete, worker context closed.');
}
void bootstrap();
