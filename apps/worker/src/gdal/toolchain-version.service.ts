import { Injectable, Logger } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * The toolchain that turns source data into geometry, captured as data.
 *
 * Originally the D-06 spike (`GdalSpikeService`), which proved GDAL and
 * tippecanoe run inside the worker's real deploy image. That behaviour is
 * preserved — the D-06 register entry cites this code as its evidence — but the
 * versions are now *returned* rather than only logged.
 *
 * Why that matters: AC-5.10 requires a replayed analysis run to reproduce an
 * identical manifest hash. The data side of that guarantee is pinned via
 * `dataset_version_id`; this is the code side. A run manifest that records the
 * dataset versions but not the GDAL/PROJ/GEOS that consumed them cannot
 * actually prove a replay is comparable.
 *
 * Version strings are kept verbatim and deliberately NOT parsed into semver:
 * `ogr2ogr --version` prints `GDAL 3.6.2, released 2023/01/02`, and the build
 * date is part of what is defensible to an auditor. The raw string is the
 * evidence; a parsed struct is an interpretation of it.
 */
export interface ToolchainVersions {
  /** Verbatim `ogr2ogr --version`, e.g. `GDAL 3.6.2, released 2023/01/02`. */
  readonly ogr2ogr: string;
  /** Verbatim `tippecanoe --version`, e.g. `tippecanoe v2.79.0`. */
  readonly tippecanoe: string;
  /** UTC ISO-8601 instant of capture. */
  readonly capturedAt: string;
}

@Injectable()
export class ToolchainVersionService {
  private readonly logger = new Logger(ToolchainVersionService.name);

  async checkOgr2ogrVersion(): Promise<string> {
    const { stdout } = await execFileAsync('ogr2ogr', ['--version']);
    return stdout.trim();
  }

  async checkTippecanoeVersion(): Promise<string> {
    // tippecanoe prints its version to stderr, not stdout.
    const { stdout, stderr } = await execFileAsync('tippecanoe', ['--version']);
    return (stdout || stderr).trim();
  }

  /**
   * Capture the full toolchain version record.
   *
   * [VERIFY: PostGIS/PROJ/GEOS versions belong in this record too, via
   * `SELECT PostGIS_Full_Version()`. That needs a DB connection, and
   * `packages/db` is currently an empty shell — wiring a half-built query here
   * would be worse than the documented gap. Tracked as D-31; add the field when
   * `packages/db` gains a real client, before the manifest schema is designed.]
   */
  async capture(): Promise<ToolchainVersions> {
    const [ogr2ogr, tippecanoe] = await Promise.all([
      this.checkOgr2ogrVersion(),
      this.checkTippecanoeVersion(),
    ]);

    return {
      ogr2ogr,
      tippecanoe,
      capturedAt: new Date().toISOString(),
    };
  }

  /** The D-06 demonstration path: prove both binaries resolve in the image. */
  async run(): Promise<ToolchainVersions> {
    const versions = await this.capture();
    this.logger.log(`ogr2ogr: ${versions.ogr2ogr}`);
    this.logger.log(`tippecanoe: ${versions.tippecanoe}`);
    return versions;
  }
}
