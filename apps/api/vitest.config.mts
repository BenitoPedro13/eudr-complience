import swc from "unplugin-swc";
import { mergeConfig } from "vitest/config";
import { baseConfig } from "@lastro/config/vitest.base";

// Shared test config lives in @lastro/config; only the genuinely app-specific
// part stays here. unplugin-swc must be per-app: it is what makes NestJS
// decorator metadata resolve under Vitest (D-18), and it needs this app's own
// .swcrc. Do NOT move spec-file exclusion into .swcrc — its top-level `exclude`
// is global to any @swc/core consumer in the process and silently breaks this
// transform (D-28, footgun 2).
export default mergeConfig(baseConfig, {
  test: {
    root: "./",
    include: ["src/**/*.spec.ts"],
    hookTimeout: 300_000,  // testcontainers can take up to 60 s on cold Docker pull
    testTimeout: 60_000,
    fileParallelism: false, // avoid starting multiple PostGIS containers at once
  },
  plugins: [
    swc.vite({
      module: { type: "es6" },
    }),
  ],
});
