/**
 * @lastro/db — Drizzle schema + migrations. THE SINGLE SCHEMA OWNER (§3.9).
 *
 * Deliberately empty. This package exists now, before it has contents, so that
 * `eslint-plugin-boundaries` has a real package to enforce against: the rule
 * that `apps/web` may never import it, and that raw SQL never leaks into
 * `apps/api`, is free to add today and a refactor to add after the first
 * violation has shipped.
 *
 * Per §3.10 and CLAUDE.md, when this package gains contents: **mocking the
 * database here is banned.** Tests run against real PostGIS via testcontainers,
 * executing the real migration history — a test schema built by a separate
 * helper diverges from production and hides exactly the migration bugs that
 * AC-5.10's reproducibility guarantee cannot survive.
 *
 * Planned layout (§3.9): `src/schema/` (app.*, ref.*), `src/queries/` (raw-SQL
 * spatial queries, typed), `src/testing/` (testcontainers harness + fixture
 * loaders), `drizzle/` (generated migrations, committed).
 */
export {};
