import { Module } from '@nestjs/common';
import { OrgController } from './org.controller';
import { OrgService } from './org.service';

/**
 * `OrgModule` — tenant organization management.
 *
 * No imports needed: `DbModule` is `@Global()`, so `DB` is injectable here
 * automatically once `DbModule` is imported in `AppModule`.
 */
@Module({
  controllers: [OrgController],
  providers: [OrgService],
})
export class OrgModule {}
