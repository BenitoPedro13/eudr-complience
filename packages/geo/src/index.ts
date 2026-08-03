/**
 * `@lastro/geo` — pure, portable domain logic (§3.9).
 *
 * No I/O, no database, no Nest, no workspace dependency. The same code runs in
 * Node, in the browser, and in the v1 React Native app — the single strongest
 * argument for the all-TypeScript stack (§3.2), enforced by
 * `forbid('pkg-geo', …)` in the root eslint config.
 *
 * Contents:
 *   verdict.ts       — §4.4.3 verdict rule engine (AC-4.5, AC-4.6)
 *   mass-balance.ts  — §4.4.4 custody DAG, conservation, allocation (AC-4.7-9)
 */

export {
  RULESET_VERSION,
  WORST_FIRST,
  effectiveSeverity,
  evaluateVerdict,
  worstVerdict,
} from './verdict.js';
export type {
  Finding,
  FindingSeverity,
  FindingType,
  Verdict,
  VerdictInput,
  VerdictOutcome,
} from './verdict.js';

export {
  ConservationError,
  CycleError,
  allocate,
  topologicalOrder,
  validateConservation,
} from './mass-balance.js';
export type {
  AllocationResult,
  ConservationViolation,
  Contribution,
  CustodyGraph,
  Delivery,
  Kg,
  Lot,
  LotInputEdge,
  ShipmentLine,
  ViolationKind,
  YieldFactor,
} from './mass-balance.js';
