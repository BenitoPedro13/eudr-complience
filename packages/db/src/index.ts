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
 */
export * from './schema/index.js';
export * from './client.js';
export type { InferSelectModel, InferInsertModel } from 'drizzle-orm';
