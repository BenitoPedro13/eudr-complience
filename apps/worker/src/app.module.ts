import { Module } from '@nestjs/common';
import { GdalModule } from './gdal/gdal.module';

@Module({
  imports: [GdalModule],
})
export class AppModule {}
