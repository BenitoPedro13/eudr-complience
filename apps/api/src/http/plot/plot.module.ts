import { Module } from '@nestjs/common';
import { PlotController } from './plot.controller';
import { PlotService } from './plot.service';

@Module({
  controllers: [PlotController],
  providers: [PlotService],
  exports: [PlotService],
})
export class PlotModule {}
