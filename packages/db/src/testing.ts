/**
 * Test-only public API for @lastro/db.
 *
 * Do not import this entry point from production code. It depends on
 * `testcontainers`, which is intentionally a devDependency.
 */
export * from './testing/postgis.js';
