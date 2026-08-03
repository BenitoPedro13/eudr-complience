import swc from "unplugin-swc";
import { mergeConfig } from "vitest/config";
import { baseConfig } from "@lastro/config/vitest.base";

// See apps/api/vitest.config.mts for why unplugin-swc stays per-app (D-18) and
// why spec exclusion must never move into .swcrc (D-28, footgun 2).
export default mergeConfig(baseConfig, {
  test: {
    root: "./",
    include: ["src/**/*.spec.ts"],
  },
  plugins: [
    swc.vite({
      module: { type: "es6" },
    }),
  ],
});
