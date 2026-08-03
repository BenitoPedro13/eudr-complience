/**
 * Verdict rule engine — §4.4.3.
 *
 * A pure function from a finding set to a verdict. Deterministic, ordered,
 * versioned. **Not** a model: a compliance officer must be able to justify the
 * decision to an auditor, so the engine returns the number of the rule that
 * fired alongside the verdict.
 *
 * This module is the single definition of `Verdict` in the repo. `packages/db`'s
 * `verdictEnum` and this union must agree; a drift between them is what this
 * file exists to prevent.
 */

import { Decimal } from 'decimal.js';

/** §4.4.3 / `packages/db` `verdictEnum`. Order matters — see `WORST_FIRST`. */
export type Verdict =
  | 'non_compliant'
  | 'insufficient_data'
  | 'needs_review'
  | 'compliant';

/** `packages/db` `findingSeverityEnum`. */
export type FindingSeverity = 'info' | 'warning' | 'blocking';

/**
 * `analysis_finding.finding_type` domain.
 *
 * The first nine come from the column comment in `packages/db`. The last two are
 * named in §4.4.1 (ambiguous cut-off year) and §4.4.2 (point representation) but
 * were missing from that comment; the column is `text`, so adding them is a
 * documentation fix, not a schema change.
 */
export type FindingType =
  | 'deforestation_post_2020'
  | 'embargo_overlap'
  | 'indigenous_land_overlap'
  | 'conservation_unit_overlap'
  | 'no_car_match'
  | 'ambiguous_car_match'
  | 'lista_suja'
  | 'area_discrepancy'
  | 'geometry_repaired'
  | 'ambiguous_cutoff_year'
  | 'point_representation_limits_analysis';

export interface Finding {
  readonly findingType: FindingType;
  readonly severity: FindingSeverity;
  /**
   * §4.4.2: evidence from the 100 m advisory buffer around a point-represented
   * plot. An advisory finding **never** drives `non_compliant` on its own —
   * enforced structurally below rather than left to the caller (AC-4.6).
   */
  readonly advisory?: boolean;
  /** Overlap in hectares, decimal string. Absent for non-geometric findings. */
  readonly overlapHa?: string;
  /** Absolute area delta introduced by geometry repair, percentage string. */
  readonly repairAreaDeltaPct?: string;
}

export interface VerdictInput {
  readonly findings: readonly Finding[];
  /** Rule 2: an unmatched polygon is unassessed, not "probably fine". */
  readonly hasAcceptedCarMatch: boolean;
  /** Rule 2 exemption + §4.4.2 semantics. */
  readonly pointRepresented: boolean;
}

export interface VerdictOutcome {
  readonly verdict: Verdict;
  /** 1-9, the §4.4.3 row that fired. Displayable, citable in the dossier. */
  readonly rule: number;
  readonly rulesetVersion: string;
  /** Machine-readable reasons; §7 renders the Portuguese copy, not this. */
  readonly reasons: readonly string[];
}

/**
 * Bump on any change to the rule table or to how a finding is classified.
 * The dossier pins this, and AC-4.4 replays against it.
 */
export const RULESET_VERSION = 'verdict-v1';

/** Finding types that make a plot non-compliant when non-advisory (rules 3-6). */
const DEFORESTATION_TYPES: ReadonlySet<FindingType> = new Set([
  'deforestation_post_2020',
]);
const EMBARGO_TYPES: ReadonlySet<FindingType> = new Set(['embargo_overlap']);
const PROTECTED_LAND_TYPES: ReadonlySet<FindingType> = new Set([
  'indigenous_land_overlap',
  'conservation_unit_overlap',
]);
const LISTA_SUJA_TYPES: ReadonlySet<FindingType> = new Set(['lista_suja']);
/** Rule 7: explicitly ambiguous states, regardless of the severity attached. */
const AMBIGUITY_TYPES: ReadonlySet<FindingType> = new Set([
  'ambiguous_cutoff_year',
  'ambiguous_car_match',
]);
const ONE_PERCENT = new Decimal(1);

/**
 * Effective severity of a finding.
 *
 * §4.4.2: an advisory finding is capped at `warning`. This is the structural
 * guarantee behind AC-4.6 — a caller cannot produce `non_compliant` from
 * buffer-only evidence even by mislabelling it `blocking`.
 */
export function effectiveSeverity(finding: Finding): FindingSeverity {
  if (finding.advisory === true) {
    return finding.severity === 'info' ? 'info' : 'warning';
  }
  return finding.severity;
}

/** A finding drives a non_compliant rule only when it is not advisory. */
function decisive(finding: Finding, types: ReadonlySet<FindingType>): boolean {
  return finding.advisory !== true && types.has(finding.findingType);
}

/**
 * Evaluate §4.4.3. Total by construction: rule 9 is unconditional, so every
 * input maps to exactly one verdict (AC-4.5).
 */
export function evaluateVerdict(input: VerdictInput): VerdictOutcome {
  const { findings, hasAcceptedCarMatch, pointRepresented } = input;
  const out = (verdict: Verdict, rule: number, reasons: string[]): VerdictOutcome => ({
    verdict,
    rule,
    rulesetVersion: RULESET_VERSION,
    reasons,
  });

  // Rule 1 — any blocking finding.
  const blocking = findings.filter((f) => effectiveSeverity(f) === 'blocking');
  if (blocking.length > 0) {
    return out('non_compliant', 1, blocking.map((f) => `blocking:${f.findingType}`));
  }

  // Rule 2 — no accepted CAR match and the plot is not point-represented.
  if (!hasAcceptedCarMatch && !pointRepresented) {
    return out('insufficient_data', 2, ['no_accepted_car_match']);
  }

  // Rule 3 — post-cut-off deforestation overlap from any pinned source.
  // The caller only emits this finding when overlap > min_overlap_ha (§4.4.1
  // sliver suppression); the threshold lives with the ruleset, not here.
  const defo = findings.filter((f) => decisive(f, DEFORESTATION_TYPES));
  if (defo.length > 0) {
    return out('non_compliant', 3, defo.map((f) => `deforestation:${f.overlapHa ?? 'unknown'}ha`));
  }

  // Rule 4 — active IBAMA embargo overlap.
  const embargo = findings.filter((f) => decisive(f, EMBARGO_TYPES));
  if (embargo.length > 0) {
    return out('non_compliant', 4, ['embargo_overlap']);
  }

  // Rule 5 — indigenous land or strict-protection conservation unit.
  const protectedLand = findings.filter((f) => decisive(f, PROTECTED_LAND_TYPES));
  if (protectedLand.length > 0) {
    return out('non_compliant', 5, protectedLand.map((f) => f.findingType));
  }

  // Rule 6 — producer CPF/CNPJ on the lista suja.
  const listaSuja = findings.filter((f) => decisive(f, LISTA_SUJA_TYPES));
  if (listaSuja.length > 0) {
    return out('non_compliant', 6, ['lista_suja']);
  }

  // Rule 7 — ambiguity: cut-off year, CAR match, or a repair delta > 1%.
  const ambiguous = findings.filter(
    (f) =>
      AMBIGUITY_TYPES.has(f.findingType) ||
      (f.findingType === 'geometry_repaired' &&
        f.repairAreaDeltaPct !== undefined &&
        new Decimal(f.repairAreaDeltaPct).abs().greaterThan(ONE_PERCENT)),
  );
  if (ambiguous.length > 0) {
    return out('needs_review', 7, ambiguous.map((f) => f.findingType));
  }

  // Rule 8 — any warning finding (including advisory evidence, capped above).
  const warnings = findings.filter((f) => effectiveSeverity(f) === 'warning');
  if (warnings.length > 0) {
    return out('needs_review', 8, warnings.map((f) => `warning:${f.findingType}`));
  }

  // Rule 9 — otherwise. NOT "EUDR compliant": "no findings against the pinned
  // sources under this ruleset" (C-07 forbids the stronger claim).
  return out('compliant', 9, []);
}

/**
 * Worst-first severity order for aggregating plot verdicts into a lot or
 * shipment verdict. Documented rather than derived so it is stable and citable.
 */
export const WORST_FIRST: readonly Verdict[] = [
  'non_compliant',
  'insufficient_data',
  'needs_review',
  'compliant',
];

/** Deterministic aggregation. An empty set is `insufficient_data`, not `compliant`. */
export function worstVerdict(verdicts: readonly Verdict[]): Verdict {
  if (verdicts.length === 0) return 'insufficient_data';
  for (const candidate of WORST_FIRST) {
    if (verdicts.includes(candidate)) return candidate;
  }
  /* c8 ignore next -- unreachable: WORST_FIRST covers the union exhaustively */
  return 'insufficient_data';
}
