import { Test, TestingModule } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { GdalSpikeService } from './gdal-spike.service';

describe('GdalSpikeService', () => {
  it("resolves through Nest's DI container in a standalone context", async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [GdalSpikeService],
    }).compile();

    const service = module.get(GdalSpikeService);
    expect(service).toBeInstanceOf(GdalSpikeService);
  });
});
