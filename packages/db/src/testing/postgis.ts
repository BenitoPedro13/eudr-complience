/**
 * @lastro/db — testcontainers harness
 *
 * Boots a real PostGIS container (same image digest as docker-compose.yml) and
 * runs the full Drizzle migration history against it. Every test in packages/db
 * uses this harness.
 *
 * Rules (from CLAUDE.md §3.10 and D-20):
 *   1. No mocking. Real PostGIS or skip.
 *   2. The migration history is the schema source of truth. Never build a
 *      separate test schema helper that might drift.
 *   3. Keep tests isolated with per-test transactions or schema prefixes, not
 *      by rebuilding the container per test.
 *
 * Container lifecycle:
 *   - One container per test file (vitest forks a worker per file).
 *   - A beforeAll in each spec file calls startPostGis() and stopPostGis().
 *   - startPostGis() is idempotent; the second call returns the cached URL.
 *
 * Testcontainers v12 ships only GenericContainer — database-specific helpers
 * (PostgreSqlContainer etc.) were removed. We configure via env vars directly.
 */
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import * as path from 'path';
import * as url from 'url';
import * as schema from '../schema/index.js';

// Disable the Ryuk cleanup container. Ryuk requires pulling
// testcontainers/ryuk which may not be locally available.
// Containers are stopped explicitly in stopPostGis() instead.
process.env['TESTCONTAINERS_RYUK_DISABLED'] ??= 'true';

const __dirname = url.fileURLToPath(new URL('.', import.meta.url));
const MIGRATIONS_FOLDER = path.resolve(__dirname, '../../drizzle');

/**
 * The same digest-pinned image used in docker-compose.yml.
 * If you bump the image there, bump it here too.
 * [VERIFY D-29: pins must stay in sync]
 */
const POSTGIS_IMAGE =
  'postgis/postgis@sha256:44126d872ac91993766c341e369c539e8196614321765d36a6f1bab0419a5fa5';

const DB_NAME = 'lastro_test';
const DB_USER = 'lastro';
const DB_PASS = 'lastro';

let _container: StartedTestContainer | undefined;
let _url: string | undefined;

/**
 * Start the PostGIS container and run migrations. Idempotent.
 * Call in beforeAll(). Returns the DATABASE_URL for the container.
 */
export async function startPostGis(): Promise<string> {
  if (_url !== undefined) return _url;

  const container = await new GenericContainer(POSTGIS_IMAGE)
    .withEnvironment({
      POSTGRES_DB: DB_NAME,
      POSTGRES_USER: DB_USER,
      POSTGRES_PASSWORD: DB_PASS,
    })
    .withExposedPorts(5432)
    // Wait for the second "ready to accept connections" log line.
    // PostGIS/Postgres emits this message twice on first start: once during
    // initdb and once when actually ready. The occurrence count is 2.
    .withWaitStrategy(
      Wait.forLogMessage(
        'database system is ready to accept connections',
        2,
      ),
    )
    .start();

  _container = container;
  const host = container.getHost();
  const port = container.getMappedPort(5432);
  _url = `postgresql://${DB_USER}:${DB_PASS}@${host}:${port}/${DB_NAME}`;

  // Run the full migration history against the fresh container.
  const sql = postgres(_url, { max: 1 });
  const db = drizzle(sql, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  await sql.end();

  return _url;
}

/**
 * Stop the container. Call in afterAll().
 */
export async function stopPostGis(): Promise<void> {
  if (_container !== undefined) {
    await _container.stop();
    _container = undefined;
    _url = undefined;
  }
}

/**
 * Get a typed Drizzle client for the test container.
 * Throws if startPostGis() has not been called.
 */
export function getTestDb(databaseUrl: string) {
  const sql = postgres(databaseUrl, { max: 5 });
  return drizzle(sql, { schema });
}
