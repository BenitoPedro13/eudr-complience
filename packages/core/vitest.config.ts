import { defineConfig } from 'vitest/config';
import swc from 'unplugin-swc';

export default defineConfig({
  plugins: [
    // Required for NestJS decorator metadata under Vitest (§3.10 / D-18).
    swc.vite({ module: { type: 'nodenext' } }),
  ],
  test: {
    globals: false,
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    // testcontainers cold-starts can take ~60 s on first pull.
    testTimeout: 300_000,
    hookTimeout: 300_000,
    // Vitest 4 moved pool options to top level.
    pool: 'forks',
  },
});
