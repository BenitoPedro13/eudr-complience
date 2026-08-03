/**
 * @lastro/db — public API
 *
 * This is the ONLY module external packages should import from.
 * Do not import directly from './schema/app', './client', etc.
 *
 * Exports:
 *   - Schema tables and enums (all named exports from schema/)
 *   - DB client helpers (getDb, resetDb, DbClient)
 *   - Type helpers for query results
 *
 * Test-only container helpers are deliberately exported from
 * `@lastro/db/testing`, not this production entry point. Keeping them out of
 * the root module prevents Node from loading the dev-only `testcontainers`
 * dependency when an application imports `@lastro/db`.
 */
export * from './schema/index.js';
export * from './client.js';
export type { InferSelectModel, InferInsertModel } from 'drizzle-orm';
