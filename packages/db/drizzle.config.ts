/**
 * Drizzle Kit configuration for @lastro/db.
 *
 * Usage:
 *   pnpm --filter @lastro/db generate   — generate migration SQL from schema
 *   pnpm --filter @lastro/db migrate    — apply pending migrations
 *   pnpm --filter @lastro/db push       — push schema directly (dev only)
 *
 * The generated migrations in drizzle/ are committed to the repo. They are the
 * authoritative source of truth for the schema history (AC-5.10). Never
 * hand-edit generated files — add a new migration instead.
 */
import type { Config } from 'drizzle-kit';

export default {
  schema: './src/schema/index.ts',
  out: './drizzle',
  dialect: 'postgresql',
  casing: 'snake_case',
  dbCredentials: {
    url: process.env['DATABASE_URL'] ?? 'postgresql://lastro:lastro@localhost:5432/lastro',
  },
} satisfies Config;
