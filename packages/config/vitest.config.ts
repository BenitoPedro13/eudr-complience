import { baseConfig } from "./vitest.base.js";

// packages/config uses the base it defines — if the shared base is broken, the
// package that owns it is the first to know.
export default baseConfig;
