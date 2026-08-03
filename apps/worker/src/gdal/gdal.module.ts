import { Module } from '@nestjs/common';
import { ToolchainVersionService } from './toolchain-version.service';

@Module({
  providers: [ToolchainVersionService],
  exports: [ToolchainVersionService],
})
export class GdalModule {}
