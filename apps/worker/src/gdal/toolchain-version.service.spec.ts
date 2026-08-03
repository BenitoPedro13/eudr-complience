import { Test, TestingModule } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { ToolchainVersionService } from './toolchain-version.service';

describe('ToolchainVersionService', () => {
  const createService = async (): Promise<ToolchainVersionService> => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ToolchainVersionService],
    }).compile();

    return module.get(ToolchainVersionService);
  };

  // D-18's evidence: Nest DI + decorator metadata resolve under Vitest via
  // unplugin-swc. Do not delete — this assertion is why D-18 is `resolved`.
  it("resolves through Nest's DI container in a standalone context", async () => {
    const service = await createService();
    expect(service).toBeInstanceOf(ToolchainVersionService);
  });

  // The real ogr2ogr/tippecanoe invocation is deliberately NOT exercised here:
  // this suite runs on a laptop that has neither binary. That they resolve is
  // proven to D-06's own standard — the real compiled app inside the real built
  // image — not in a unit test. What *is* unit-testable is the shape of the
  // record the manifest will eventually consume, so that is what is asserted.
  it('captures a structured record with verbatim version strings', async () => {
    const service = await createService();

    vi.spyOn(service, 'checkOgr2ogrVersion').mockResolvedValue(
      'GDAL 3.6.2, released 2023/01/02',
    );
    vi.spyOn(service, 'checkTippecanoeVersion').mockResolvedValue(
      'tippecanoe v2.79.0',
    );

    const versions = await service.capture();

    // Verbatim, not parsed into semver: the release date in GDAL's string is
    // part of what is defensible to an auditor.
    expect(versions.ogr2ogr).toBe('GDAL 3.6.2, released 2023/01/02');
    expect(versions.tippecanoe).toBe('tippecanoe v2.79.0');
    expect(versions.capturedAt).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    );
  });
});
