import { Module } from '@nestjs/common';
import { DossierService } from './dossier.service.js';

/**
 * `DossierModule` — Stage 5: dossier generation (§4.5).
 *
 * Assembles a JCS-canonicalised manifest, hashes it, and renders a PDF.
 * The manifest is the authoritative record; the PDF is a view.
 */
@Module({
  providers: [DossierService],
  exports: [DossierService],
})
export class DossierModule {}
