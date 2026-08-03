/**
 * @lastro/db — typed Postgres client
 *
 * The sole entry-point for establishing a database connection. Every app/
 * worker that needs the database must go through this, not build its own
 * connection string. Configuration is read from the validated Zod env schema
 * in @lastro/config.
 *
 * Usage:
 *   import { getDb } from '@lastro/db';
 *   const db = getDb();
 *   const rows = await db.select().from(organization).where(...);
 */
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema/index.js';

export type DbClient = ReturnType<typeof drizzle<typeof schema>>;

let _db: DbClient | undefined;

/**
 * Returns a singleton Drizzle client. The connection URL is read from
 * DATABASE_URL at call time (not module load time) so tests can inject it via
 * environment before the first call.
 */
export function getDb(databaseUrl?: string): DbClient {
  if (_db) return _db;
  const url = databaseUrl ?? process.env['DATABASE_URL'];
  if (!url) {
    throw new Error(
      'DATABASE_URL is not set. Check your .env file and @lastro/config.',
    );
  }
  const sql = postgres(url, {
    // Reasonable defaults for the app. Tests may use testcontainers instead.
    max: 10,
    idle_timeout: 20,
    connect_timeout: 10,
  });
  _db = drizzle(sql, { schema });
  return _db;
}

/**
 * Discard the singleton. Used in tests to reset the client between containers.
 */
export function resetDb(): void {
  _db = undefined;
}
