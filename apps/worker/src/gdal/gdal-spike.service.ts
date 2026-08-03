import { Injectable, Logger } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

@Injectable()
export class GdalSpikeService {
  private readonly logger = new Logger(GdalSpikeService.name);

  async checkOgr2ogrVersion(): Promise<string> {
    const { stdout } = await execFileAsync('ogr2ogr', ['--version']);
    return stdout.trim();
  }

  async checkTippecanoeVersion(): Promise<string> {
    const { stdout, stderr } = await execFileAsync('tippecanoe', ['--version']);
    return (stdout || stderr).trim();
  }

  async run(): Promise<void> {
    const ogrVersion = await this.checkOgr2ogrVersion();
    this.logger.log(`ogr2ogr: ${ogrVersion}`);

    const tippecanoeVersion = await this.checkTippecanoeVersion();
    this.logger.log(`tippecanoe: ${tippecanoeVersion}`);
  }
}
