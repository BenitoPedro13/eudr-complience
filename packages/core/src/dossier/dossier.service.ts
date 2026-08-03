import { Injectable, Inject } from '@nestjs/common';
import { DB, type Db } from '../db/db.module.js';

export interface DossierRecord {
  dossierId: bigint;
  /** SHA-256 of JCS-canonicalised manifest (hex). */
  contentSha256: string;
  pdfObjectKey: string;
  pdfByteSize: number;
}

/**
 * `DossierService` — Stage 5: dossier generation (§4.5).
 *
 * TODO: fetch analysis results, assemble manifest JSON (§4.5.1 schema),
 * JCS-canonicalise, SHA-256 hash, write dossier row, render PDF
 * (@react-pdf/renderer, D-08: verify determinism), upload to R2.
 */
@Injectable()
export class DossierService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async generate(
    _runId: bigint,
    _orgId: string,
  ): Promise<DossierRecord> {
    throw new Error('DossierService.generate not yet implemented');
  }
}
