import { Module } from '@nestjs/common';
import { GdalSpikeService } from './gdal-spike.service';

@Module({
  providers: [GdalSpikeService],
  exports: [GdalSpikeService],
})
export class GdalModule {}
