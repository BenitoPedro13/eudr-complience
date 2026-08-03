import { defineConfig } from 'vitest/config';

/**
 * `packages/geo` is pure: no decorators, no I/O, no database. Plain Vitest,
 * no swc plugin (contrast `packages/core`, which needs it for Nest metadata).
 *
 * §3.10 puts this package in the "absolute floor" tier — the verdict engine and
 * mass balance are where a wrong answer is silent.
 */
export default defineConfig({
  test: {
    globals: false,
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.spec.ts', 'src/index.ts'],
      thresholds: { branches: 90, lines: 90, functions: 90, statements: 90 },
    },
  },
});
