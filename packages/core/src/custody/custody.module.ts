import { Module } from '@nestjs/common';
import { CustodyService } from './custody.service.js';

/**
 * `CustodyModule` — Stage 4b: chain of custody and mass balance (§4.4.4).
 *
 * Validates delivery → lot → shipment mass balance.
 */
@Module({
  providers: [CustodyService],
  exports: [CustodyService],
})
export class CustodyModule {}
