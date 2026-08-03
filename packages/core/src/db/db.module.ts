import { Module, Global } from '@nestjs/common';
import { getDb, type DbClient } from '@lastro/db';

/**
 * Token for injecting the Drizzle database client.
 *
 * Usage: `@Inject(DB) private readonly db: DbClient`
 */
export const DB = Symbol('DB');

/** Type alias for the injected Drizzle client. */
export type Db = DbClient;

/**
 * `DbModule` — global provider of the single Drizzle + postgres.js client.
 *
 * Marked `@Global` so every domain module in `packages/core` can inject `DB`
 * without explicitly importing `DbModule`. Only `AppModule` (in `apps/api`) and
 * the worker root module need to import `DbModule` once; all downstream modules
 * receive the provider automatically.
 *
 * The `DATABASE_URL` env variable is parsed and validated by `packages/config`
 * before the Nest bootstrap chain runs, so by the time this factory executes the
 * URL is guaranteed present and well-formed.
 *
 * Per §3.10 and CLAUDE.md: **no mocking**. Tests that need a database use the
 * testcontainers harness from `@lastro/db` to boot a real PostGIS instance,
 * then override the `DB` provider:
 *
 * ```ts
 * const { db, teardown } = await startTestDb();
 * const module = await Test.createTestingModule({ imports: [...] })
 *   .overrideProvider(DB).useValue(db)
 *   .compile();
 * ```
 */
@Global()
@Module({
  providers: [
    {
      provide: DB,
      useFactory: () => {
        const url = process.env['DATABASE_URL'];
        if (!url) {
          throw new Error(
            'DATABASE_URL is not set. ' +
              'Call parseEnv() before NestFactory.create() so this fails at boot.',
          );
        }
        return getDb(url);
      },
    },
  ],
  exports: [DB],
})
export class DbModule {}
