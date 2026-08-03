// @ts-check
import boundaries from 'eslint-plugin-boundaries';
import tseslint from 'typescript-eslint';

/**
 * Root eslint config, existing for ONE reason: `eslint-plugin-boundaries`.
 *
 * §3.9 specifies biome for format + most lint rules, "with eslint retained
 * solely for eslint-plugin-boundaries". The per-app eslint+prettier setup that
 * `nest new` produced is a documented deviation (D-30) — this file is the part
 * §3.9 actually asks for.
 *
 * The dependency rules from §3.9:
 *
 *   apps/web     → packages/{contracts, geo}       # NEVER db, NEVER core
 *   apps/api     → packages/{core, db, contracts, geo}
 *   apps/worker  → packages/{core, db, contracts, geo}
 *   packages/core→ packages/{db, contracts, geo}
 *   packages/geo → nothing                          # pure, portable, no I/O
 *
 * "apps/web importing packages/db fails the build. That single rule is what
 * keeps a business rule from quietly appearing in a React component."
 *
 * IMPLEMENTATION NOTE (verified empirically with the plugin's debug mode, not
 * assumed). Written against eslint-plugin-boundaries v7's
 * `boundaries/dependencies` rule — the v5 `element-types` rule and its `rules`
 * option are both deprecated.
 *
 * Targets are matched by MODULE SOURCE (`@lastro/db`), not by resolved element
 * type. In a pnpm workspace, `@lastro/core` resolves through a symlink at
 * `packages/db/node_modules/@lastro/core/dist/index.js`, which the plugin
 * classifies by *path* as belonging to `packages/db` — i.e. as an internal
 * self-dependency, which is skipped by default. Matching on the import
 * specifier sidesteps symlink resolution entirely and is what actually fires.
 * `checkAllOrigins: true` is required for the same reason: workspace packages
 * are reported with origin "external".
 */

const WORKSPACE = {
  core: '@lastro/core',
  db: '@lastro/db',
  contracts: '@lastro/contracts',
  geo: '@lastro/geo',
  config: '@lastro/config',
};

/** Deny `from` the right to import each of `forbidden`. */
const forbid = (fromType, forbidden) => ({
  from: { element: { type: fromType } },
  disallow: {
    to: { module: { source: forbidden } },
  },
});

export default [
  {
    files: ['apps/**/*.ts', 'apps/**/*.tsx', 'packages/**/*.ts'],
    ignores: ['**/dist/**', '**/node_modules/**'],
    // The TS parser is here only so the boundary rule can read import
    // statements. Style and correctness linting stays per-app (D-30).
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { sourceType: 'module', ecmaVersion: 'latest' },
    },
    plugins: { boundaries },
    settings: {
      'boundaries/elements': [
        { type: 'app-web', pattern: 'apps/web' },
        { type: 'app-api', pattern: 'apps/api' },
        { type: 'app-worker', pattern: 'apps/worker' },
        { type: 'pkg-core', pattern: 'packages/core' },
        { type: 'pkg-db', pattern: 'packages/db' },
        { type: 'pkg-contracts', pattern: 'packages/contracts' },
        { type: 'pkg-geo', pattern: 'packages/geo' },
        { type: 'pkg-config', pattern: 'packages/config' },
      ],
    },
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          // Allow by default and enumerate what is forbidden. The inverse
          // (default: disallow) would also have to enumerate every legitimate
          // external import — node:*, @nestjs/*, zod — which is noise that
          // obscures the five rules that actually matter.
          default: 'allow',
          checkAllOrigins: true,
          // Required by the symlink behaviour described above: because the
          // resolved path of `@lastro/core` lands inside packages/db's own
          // node_modules, the plugin treats it as an INTERNAL dependency of
          // packages/db and skips it by default. Without this, every policy
          // below silently matches nothing.
          checkInternals: true,
          policies: [
            // The rule §3.9 calls out by name: a business rule must never
            // quietly appear in a React component.
            forbid('app-web', [WORKSPACE.db, WORKSPACE.core]),

            // packages/db is the schema owner and sits BELOW core.
            forbid('pkg-db', [WORKSPACE.core]),

            // packages/geo is pure and portable — no I/O, no DB, no Nest — so
            // it runs unchanged in Node, the browser, and React Native (§3.2).
            forbid('pkg-geo', Object.values(WORKSPACE)),

            // packages/config sits at the bottom of the graph.
            forbid('pkg-config', Object.values(WORKSPACE)),

            // packages/contracts is shared by api, web and worker; it must stay
            // free of domain and persistence concerns.
            forbid('pkg-contracts', [WORKSPACE.core, WORKSPACE.db]),
          ],
        },
      ],
    },
  },
];
