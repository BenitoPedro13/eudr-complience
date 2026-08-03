import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  RULESET_VERSION,
  effectiveSeverity,
  evaluateVerdict,
  worstVerdict,
  type Finding,
  type FindingSeverity,
  type FindingType,
  type Verdict,
} from './verdict.js';

const ALL_TYPES: FindingType[] = [
  'deforestation_post_2020',
  'embargo_overlap',
  'indigenous_land_overlap',
  'conservation_unit_overlap',
  'no_car_match',
  'ambiguous_car_match',
  'lista_suja',
  'area_discrepancy',
  'geometry_repaired',
  'ambiguous_cutoff_year',
  'point_representation_limits_analysis',
];
const ALL_SEVERITIES: FindingSeverity[] = ['info', 'warning', 'blocking'];
const ALL_VERDICTS: Verdict[] = [
  'compliant',
  'needs_review',
  'non_compliant',
  'insufficient_data',
];

describe('AC-4.5 — the verdict rules are total', () => {
  /**
   * §4.4.3 says "every one of the 2^n finding-set combinations over the defined
   * finding types maps to exactly one verdict". A full 2^n over (type × severity
   * × advisory) is 2^66; the rules only ever inspect *which* types are present
   * and at what effective severity, so the exhaustive space that can change the
   * answer is the power set of the 11 types (2^11) crossed with the severity and
   * advisory assignment of each present type. Enumerating the power set with
   * every severity/advisory assignment applied uniformly, plus the two booleans,
   * covers every branch of the rule table.
   */
  it('maps every finding-type subset × severity × flags to exactly one verdict', () => {
    let cases = 0;
    for (let mask = 0; mask < 1 << ALL_TYPES.length; mask += 1) {
      const present = ALL_TYPES.filter((_, i) => (mask & (1 << i)) !== 0);
      for (const severity of ALL_SEVERITIES) {
        for (const advisory of [false, true]) {
          for (const hasAcceptedCarMatch of [false, true]) {
            for (const pointRepresented of [false, true]) {
              const findings: Finding[] = present.map((findingType) => ({
                findingType,
                severity,
                advisory,
              }));
              const outcome = evaluateVerdict({
                findings,
                hasAcceptedCarMatch,
                pointRepresented,
              });
              expect(ALL_VERDICTS).toContain(outcome.verdict);
              expect(outcome.rule).toBeGreaterThanOrEqual(1);
              expect(outcome.rule).toBeLessThanOrEqual(9);
              expect(outcome.rulesetVersion).toBe(RULESET_VERSION);
              cases += 1;
            }
          }
        }
      }
    }
    // 2^11 subsets × 3 severities × 2 advisory × 2 × 2
    expect(cases).toBe(2048 * 3 * 2 * 2 * 2);
  });

  it('is deterministic: identical input yields an identical outcome', () => {
    const input = {
      findings: [
        { findingType: 'geometry_repaired', severity: 'warning' } as Finding,
      ],
      hasAcceptedCarMatch: true,
      pointRepresented: false,
    };
    const first = JSON.stringify(evaluateVerdict(input));
    for (let i = 0; i < 100; i += 1) {
      expect(JSON.stringify(evaluateVerdict(input))).toBe(first);
    }
  });
});

describe('§4.4.3 rule ordering', () => {
  it('rule 1 — any blocking finding wins, even with a clean CAR match', () => {
    const outcome = evaluateVerdict({
      findings: [{ findingType: 'lista_suja', severity: 'blocking' }],
      hasAcceptedCarMatch: true,
      pointRepresented: false,
    });
    expect(outcome.verdict).toBe('non_compliant');
    expect(outcome.rule).toBe(1);
  });

  it('rule 2 — an unmatched polygon is insufficient_data, never compliant', () => {
    const outcome = evaluateVerdict({
      findings: [],
      hasAcceptedCarMatch: false,
      pointRepresented: false,
    });
    expect(outcome.verdict).toBe('insufficient_data');
    expect(outcome.rule).toBe(2);
  });

  it('rule 2 does not fire for point-represented plots', () => {
    const outcome = evaluateVerdict({
      findings: [],
      hasAcceptedCarMatch: false,
      pointRepresented: true,
    });
    expect(outcome.verdict).toBe('compliant');
    expect(outcome.rule).toBe(9);
  });

  it('rule 3 — post-cut-off deforestation beats embargo and protected land', () => {
    const outcome = evaluateVerdict({
      findings: [
        { findingType: 'embargo_overlap', severity: 'info' },
        { findingType: 'deforestation_post_2020', severity: 'info', overlapHa: '2.500' },
      ],
      hasAcceptedCarMatch: true,
      pointRepresented: false,
    });
    expect(outcome.verdict).toBe('non_compliant');
    expect(outcome.rule).toBe(3);
    expect(outcome.reasons).toContain('deforestation:2.500ha');
  });

  it('rules 4-6 — embargo, protected land and lista suja each fire in order', () => {
    const cases: [FindingType, number][] = [
      ['embargo_overlap', 4],
      ['indigenous_land_overlap', 5],
      ['conservation_unit_overlap', 5],
      ['lista_suja', 6],
    ];
    for (const [findingType, rule] of cases) {
      const outcome = evaluateVerdict({
        findings: [{ findingType, severity: 'info' }],
        hasAcceptedCarMatch: true,
        pointRepresented: false,
      });
      expect(outcome.verdict).toBe('non_compliant');
      expect(outcome.rule).toBe(rule);
    }
  });

  it('rule 7 — an ambiguous cut-off year is needs_review, not compliant (AC-4.2)', () => {
    const outcome = evaluateVerdict({
      findings: [{ findingType: 'ambiguous_cutoff_year', severity: 'info' }],
      hasAcceptedCarMatch: true,
      pointRepresented: false,
    });
    expect(outcome.verdict).toBe('needs_review');
    expect(outcome.rule).toBe(7);
  });

  it('rule 7 — a geometry repair area delta above 1% is needs_review', () => {
    const outcome = evaluateVerdict({
      findings: [
        {
          findingType: 'geometry_repaired',
          severity: 'info',
          repairAreaDeltaPct: '1.000000000000000001',
        },
      ],
      hasAcceptedCarMatch: true,
      pointRepresented: false,
    });
    expect(outcome.verdict).toBe('needs_review');
    expect(outcome.rule).toBe(7);
  });

  it('rule 7 — a geometry repair area delta at 1% remains info-only', () => {
    const outcome = evaluateVerdict({
      findings: [
        {
          findingType: 'geometry_repaired',
          severity: 'info',
          repairAreaDeltaPct: '1.000000',
        },
      ],
      hasAcceptedCarMatch: true,
      pointRepresented: false,
    });
    expect(outcome.verdict).toBe('compliant');
    expect(outcome.rule).toBe(9);
  });

  it('rule 8 — a bare warning is needs_review', () => {
    const outcome = evaluateVerdict({
      findings: [{ findingType: 'area_discrepancy', severity: 'warning' }],
      hasAcceptedCarMatch: true,
      pointRepresented: false,
    });
    expect(outcome.verdict).toBe('needs_review');
    expect(outcome.rule).toBe(8);
  });

  it('rule 9 — info-only findings with a match are compliant', () => {
    const outcome = evaluateVerdict({
      findings: [{ findingType: 'geometry_repaired', severity: 'info' }],
      hasAcceptedCarMatch: true,
      pointRepresented: false,
    });
    expect(outcome.verdict).toBe('compliant');
    expect(outcome.rule).toBe(9);
    expect(outcome.reasons).toEqual([]);
  });
});

describe('AC-4.6 — point plots never reach non_compliant on advisory evidence alone', () => {
  it('caps advisory findings at warning', () => {
    expect(effectiveSeverity({ findingType: 'lista_suja', severity: 'blocking', advisory: true }))
      .toBe('warning');
    expect(effectiveSeverity({ findingType: 'lista_suja', severity: 'info', advisory: true }))
      .toBe('info');
    expect(effectiveSeverity({ findingType: 'lista_suja', severity: 'blocking' }))
      .toBe('blocking');
  });

  it('property: advisory-only finding sets on point plots are never non_compliant', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            findingType: fc.constantFrom(...ALL_TYPES),
            severity: fc.constantFrom(...ALL_SEVERITIES),
          }),
          { minLength: 1, maxLength: 8 },
        ),
        fc.boolean(),
        (raw, hasAcceptedCarMatch) => {
          const findings: Finding[] = raw.map((f) => ({ ...f, advisory: true }));
          const outcome = evaluateVerdict({
            findings,
            hasAcceptedCarMatch,
            pointRepresented: true,
          });
          return outcome.verdict !== 'non_compliant';
        },
      ),
      { numRuns: 2000 },
    );
  });
});

describe('worstVerdict', () => {
  it('orders non_compliant > insufficient_data > needs_review > compliant', () => {
    expect(worstVerdict(['compliant', 'needs_review'])).toBe('needs_review');
    expect(worstVerdict(['needs_review', 'insufficient_data'])).toBe('insufficient_data');
    expect(worstVerdict(['insufficient_data', 'non_compliant'])).toBe('non_compliant');
    expect(worstVerdict(['compliant', 'compliant'])).toBe('compliant');
  });

  it('treats an empty set as insufficient_data, not compliant', () => {
    expect(worstVerdict([])).toBe('insufficient_data');
  });

  it('is order-independent', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...ALL_VERDICTS), { minLength: 1 }), (vs) => {
        const reversed = [...vs].reverse();
        return worstVerdict(vs) === worstVerdict(reversed);
      }),
    );
  });
});
