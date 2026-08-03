import { Module } from '@nestjs/common';
import { GeometryModule } from '@lastro/core';
import { PlotGeometryController } from './plot-geometry.controller';
import { PlotGeometryService } from './plot-geometry.service';

@Module({
  imports: [GeometryModule],
  controllers: [PlotGeometryController],
  providers: [PlotGeometryService],
  exports: [PlotGeometryService],
})
export class PlotGeometryModule {}
