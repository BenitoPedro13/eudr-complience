import { Injectable, Inject } from '@nestjs/common';
import { DB, type Db } from '../db/db.module.js';

export interface MassBalanceResult {
  balanced: boolean;
  netErrorKg: number;
  violations: string[];
}

/**
 * `CustodyService` — chain of custody and mass balance (§4.4.4).
 *
 * TODO: fetch delivery→lot→shipment_line graph, call validateMassBalance
 * from packages/geo, write violations as finding rows.
 */
@Injectable()
export class CustodyService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async validateShipment(
    _shipmentId: bigint,
    _runId: bigint,
  ): Promise<MassBalanceResult> {
    throw new Error('CustodyService.validateShipment not yet implemented');
  }
}
