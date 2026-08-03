import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: false,
    // Tests here boot real PostGIS via testcontainers.
    // They are NOT unit tests and take 20-60s cold (image pull) or 5-10s warm.
    // Do not mock the database. Do not import this package without a real PostGIS.
    //
    // RYUK_DISABLED: testcontainers uses a RYUK cleanup container; on restricted
    // Docker envs (no network access, cached images only), set
    // TESTCONTAINERS_RYUK_DISABLED=true in the environment.
    //
    // Per CLAUDE.md §3.10: mocking the database here is banned.
    environment: 'node',
    testTimeout: 120_000,  // container start + migration + query
    hookTimeout: 120_000,
    include: ['src/**/*.spec.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.spec.ts', 'src/testing/**'],
    },
  },
});
