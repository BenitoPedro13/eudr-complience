import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import { GdalSpikeService } from './gdal/gdal-spike.service';

async function bootstrap() {
  const logger = new Logger('bootstrap');
  const app = await NestFactory.createApplicationContext(AppModule);

  const gdalSpike = app.get(GdalSpikeService);
  await gdalSpike.run();

  await app.close();
  logger.log('D-06 spike complete, worker context closed.');
}
void bootstrap();
