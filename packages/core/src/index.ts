/**
 * @lastro/core — domain logic as Nest modules (§3.9).
 *
 * Deliberately empty, for the same boundary-enforcement reason as `@lastro/db`.
 *
 * May import `@lastro/{db, contracts, geo}`. May **not** be imported by
 * `apps/web` — that single rule is what keeps a business rule from quietly
 * appearing in a React component.
 *
 * Note the layering (§3.9): Nest modules police boundaries *within* this
 * package; eslint polices boundaries *between* packages. Neither alone is
 * sufficient.
 *
 * Planned layout (§3.9):
 * `src/{ingest,geometry,match,risk,custody,dossier,sources}/<name>.{module,service,spec}.ts`
 *
 * Per §3.10 and CLAUDE.md, mocking the database is banned in this package.
 */
export {};
