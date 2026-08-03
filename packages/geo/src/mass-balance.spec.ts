import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { Decimal } from 'decimal.js';
import {
  ConservationError,
  CycleError,
  allocate,
  topologicalOrder,
  validateConservation,
  type CustodyGraph,
  type Delivery,
  type LotInputEdge,
} from './mass-balance.js';

// ---------------------------------------------------------------------------
// Fixtures — F1 tier: generated custody graphs, zero geometry (§4.0)
// ---------------------------------------------------------------------------

/** Yield factors chosen so every product is exact at 3 dp — see AC-4.7 note. */
const YIELD_FACTORS = ['1.000000', '0.500000', '0.250000', '0.800000'];

interface SimpleGraphSpec {
  readonly deliveryKgs: readonly number[];
  readonly yields: readonly string[];
}

/**
 * One processing lot fed by every delivery, shipped whole.
 * `lot.quantity_kg` is exactly the produced mass, so conservation holds tightly.
 */
function buildSimpleGraph(spec: SimpleGraphSpec): CustodyGraph {
  const deliveries: Delivery[] = spec.deliveryKgs.map((kg, i) => ({
    deliveryId: `d${String(i).padStart(3, '0')}`,
    plotId: `plot-${i}`,
    producerId: `prod-${i}`,
    quantityKg: new Decimal(kg).toFixed(3),
  }));
  const lotInputs: LotInputEdge[] = deliveries.map((delivery, i) => ({
    lotInputId: `li${i}`,
    lotId: 'lot-1',
    srcDeliveryId: delivery.deliveryId,
    quantityKg: delivery.quantityKg,
    yieldFactor: spec.yields[i % spec.yields.length]!,
  }));
  const produced = lotInputs.reduce(
    (acc, e) => acc.plus(new Decimal(e.quantityKg).mul(e.yieldFactor)),
    new Decimal(0),
  );
  return {
    deliveries,
    lots: [{ lotId: 'lot-1', quantityKg: produced.toFixed(3) }],
    lotInputs,
    shipmentLines: [
      {
        shipmentLineId: 'sl1',
        shipmentId: 'ship-1',
        lotId: 'lot-1',
        quantityKg: produced.toFixed(3),
      },
    ],
  };
}

const simpleGraphArb = fc
  .record({
    deliveryKgs: fc.array(fc.integer({ min: 1, max: 100_000 }), {
      minLength: 1,
      maxLength: 12,
    }),
    yields: fc.array(fc.constantFrom(...YIELD_FACTORS), { minLength: 1, maxLength: 4 }),
  })
  .map(buildSimpleGraph);

// ---------------------------------------------------------------------------
// AC-4.9 — cycles
// ---------------------------------------------------------------------------

describe('AC-4.9 — a cyclic lot_input graph is rejected', () => {
  const cyclic: CustodyGraph = {
    deliveries: [],
    lots: [
      { lotId: 'A', quantityKg: '100.000' },
      { lotId: 'B', quantityKg: '100.000' },
    ],
    lotInputs: [
      { lotInputId: '1', lotId: 'A', srcLotId: 'B', quantityKg: '100.000', yieldFactor: '1.000000' },
      { lotInputId: '2', lotId: 'B', srcLotId: 'A', quantityKg: '100.000', yieldFactor: '1.000000' },
    ],
    shipmentLines: [],
  };

  it('throws CycleError naming the cycle', () => {
    expect(() => topologicalOrder(cyclic)).toThrow(CycleError);
    try {
      topologicalOrder(cyclic);
    } catch (error) {
      expect((error as CycleError).cycle).toContain('A');
      expect((error as CycleError).cycle).toContain('B');
    }
  });

  it('blocks allocation', () => {
    expect(() => allocate(cyclic, 'ship-1')).toThrow(CycleError);
  });

  it('orders an acyclic graph with consumers after their sources', () => {
    const graph: CustodyGraph = {
      deliveries: [],
      lots: [
        { lotId: 'blend', quantityKg: '100.000' },
        { lotId: 'base', quantityKg: '100.000' },
      ],
      lotInputs: [
        {
          lotInputId: '1',
          lotId: 'blend',
          srcLotId: 'base',
          quantityKg: '100.000',
          yieldFactor: '1.000000',
        },
      ],
      shipmentLines: [],
    };
    const order = topologicalOrder(graph);
    expect(order.indexOf('base')).toBeLessThan(order.indexOf('blend'));
  });
});

// ---------------------------------------------------------------------------
// AC-4.8 — conservation
// ---------------------------------------------------------------------------

describe('AC-4.8 — an unbalanced graph names the violating lot and blocks allocation', () => {
  it('detects mass creation', () => {
    const graph = buildSimpleGraph({ deliveryKgs: [1000], yields: ['0.500000'] });
    const inflated: CustodyGraph = {
      ...graph,
      lots: [{ lotId: 'lot-1', quantityKg: '900.000' }], // 1000 × 0.5 = 500 produced
    };
    const violations = validateConservation(inflated);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.kind).toBe('mass_created');
    expect(violations[0]!.subjectId).toBe('lot-1');
    expect(violations[0]!.expectedKg).toBe('900.000');
    expect(violations[0]!.actualKg).toBe('500.000');
    expect(() => allocate(inflated, 'ship-1')).toThrow(ConservationError);
  });

  it('detects a double-spent delivery', () => {
    const graph: CustodyGraph = {
      deliveries: [
        { deliveryId: 'd1', plotId: 'p1', producerId: 'pr1', quantityKg: '100.000' },
      ],
      lots: [{ lotId: 'lot-1', quantityKg: '150.000' }],
      lotInputs: [
        { lotInputId: '1', lotId: 'lot-1', srcDeliveryId: 'd1', quantityKg: '100.000', yieldFactor: '1.000000' },
        { lotInputId: '2', lotId: 'lot-1', srcDeliveryId: 'd1', quantityKg: '50.000', yieldFactor: '1.000000' },
      ],
      shipmentLines: [
        { shipmentLineId: 'sl1', shipmentId: 'ship-1', lotId: 'lot-1', quantityKg: '150.000' },
      ],
    };
    const violations = validateConservation(graph);
    expect(violations.map((v) => v.kind)).toContain('delivery_overdrawn');
    expect(violations.find((v) => v.kind === 'delivery_overdrawn')!.subjectId).toBe('d1');
  });

  it('detects a lot shipped beyond its quantity', () => {
    const graph: CustodyGraph = {
      deliveries: [
        { deliveryId: 'd1', plotId: 'p1', producerId: 'pr1', quantityKg: '100.000' },
      ],
      lots: [{ lotId: 'lot-1', quantityKg: '100.000' }],
      lotInputs: [
        { lotInputId: '1', lotId: 'lot-1', srcDeliveryId: 'd1', quantityKg: '100.000', yieldFactor: '1.000000' },
      ],
      shipmentLines: [
        { shipmentLineId: 'sl1', shipmentId: 'ship-1', lotId: 'lot-1', quantityKg: '80.000' },
        { shipmentLineId: 'sl2', shipmentId: 'ship-2', lotId: 'lot-1', quantityKg: '80.000' },
      ],
    };
    const violations = validateConservation(graph);
    expect(violations.map((v) => v.kind)).toContain('lot_overdrawn');
  });

  it('rejects an edge with no source and an edge with two sources', () => {
    const graph: CustodyGraph = {
      deliveries: [
        { deliveryId: 'd1', plotId: 'p1', producerId: 'pr1', quantityKg: '100.000' },
      ],
      lots: [{ lotId: 'lot-1', quantityKg: '1.000' }],
      lotInputs: [
        { lotInputId: 'none', lotId: 'lot-1', quantityKg: '1.000', yieldFactor: '1.000000' },
        {
          lotInputId: 'both',
          lotId: 'lot-1',
          srcDeliveryId: 'd1',
          srcLotId: 'lot-1',
          quantityKg: '1.000',
          yieldFactor: '1.000000',
        },
      ],
      shipmentLines: [],
    };
    const kinds = validateConservation(graph).map((v) => v.kind);
    expect(kinds.filter((k) => k === 'malformed_edge')).toHaveLength(2);
  });

  it('flags references to rows absent from the graph', () => {
    const graph: CustodyGraph = {
      deliveries: [],
      lots: [{ lotId: 'lot-1', quantityKg: '1.000' }],
      lotInputs: [
        { lotInputId: '1', lotId: 'lot-1', srcDeliveryId: 'ghost', quantityKg: '1.000', yieldFactor: '1.000000' },
        { lotInputId: '2', lotId: 'ghost-lot', srcDeliveryId: 'ghost', quantityKg: '1.000', yieldFactor: '1.000000' },
        { lotInputId: '3', lotId: 'lot-1', srcLotId: 'ghost-lot', quantityKg: '1.000', yieldFactor: '1.000000' },
      ],
      shipmentLines: [
        { shipmentLineId: 'sl1', shipmentId: 'ship-1', lotId: 'ghost-lot', quantityKg: '1.000' },
      ],
    };
    const kinds = validateConservation(graph).map((v) => v.kind);
    expect(kinds.filter((k) => k === 'unknown_source')).toHaveLength(4);
  });

  it('accepts a balanced graph', () => {
    expect(validateConservation(buildSimpleGraph({ deliveryKgs: [100, 250], yields: ['0.500000'] })))
      .toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// AC-4.7 — allocation
// ---------------------------------------------------------------------------

describe('AC-4.7 — allocation conserves kilograms', () => {
  it('property: allocated kg sum to the shipment quantity within 1e-6 relative, 2000 cases', () => {
    fc.assert(
      fc.property(simpleGraphArb, (graph) => {
        const result = allocate(graph, 'ship-1');
        const shipped = new Decimal(result.shipmentQuantityKg);
        const allocated = result.contributions.reduce(
          (acc, c) => acc.plus(c.kg),
          new Decimal(0),
        );
        const drift = allocated.minus(shipped).abs().div(shipped);
        const sharePct = result.contributions.reduce(
          (acc, c) => acc.plus(c.sharePct),
          new Decimal(0),
        );
        return (
          shipped.greaterThan(0) &&
          drift.lessThanOrEqualTo('1e-6') &&
          sharePct.minus(100).abs().lessThanOrEqualTo('1e-4')
        );
      }),
      { numRuns: 2000 },
    );
  });

  it('property: no delivery is over-allocated', () => {
    fc.assert(
      fc.property(simpleGraphArb, (graph) => {
        const result = allocate(graph, 'ship-1');
        const availableById = new Map(
          graph.deliveries.map((x) => [x.deliveryId, new Decimal(x.quantityKg)]),
        );
        return result.contributions.every((c) =>
          new Decimal(c.kg).lessThanOrEqualTo(availableById.get(c.deliveryId)!.plus('1e-6')),
        );
      }),
      { numRuns: 2000 },
    );
  });

  it('allocates a two-level graph back to the originating plots', () => {
    // 1000 kg cereja -> 500 kg beneficiado (yield 0.5), blended 50/50 with a
    // second producer, then 400 kg of the blend is shipped.
    const graph: CustodyGraph = {
      deliveries: [
        { deliveryId: 'dA', plotId: 'pA', producerId: 'prA', quantityKg: '1000.000' },
        { deliveryId: 'dB', plotId: 'pB', producerId: 'prB', quantityKg: '1000.000' },
      ],
      lots: [
        { lotId: 'benef-A', quantityKg: '500.000' },
        { lotId: 'benef-B', quantityKg: '500.000' },
        { lotId: 'blend', quantityKg: '1000.000' },
      ],
      lotInputs: [
        { lotInputId: '1', lotId: 'benef-A', srcDeliveryId: 'dA', quantityKg: '1000.000', yieldFactor: '0.500000' },
        { lotInputId: '2', lotId: 'benef-B', srcDeliveryId: 'dB', quantityKg: '1000.000', yieldFactor: '0.500000' },
        { lotInputId: '3', lotId: 'blend', srcLotId: 'benef-A', quantityKg: '500.000', yieldFactor: '1.000000' },
        { lotInputId: '4', lotId: 'blend', srcLotId: 'benef-B', quantityKg: '500.000', yieldFactor: '1.000000' },
      ],
      shipmentLines: [
        { shipmentLineId: 'sl1', shipmentId: 'ship-1', lotId: 'blend', quantityKg: '400.000' },
      ],
    };
    const result = allocate(graph, 'ship-1');
    expect(result.shipmentQuantityKg).toBe('400.000');
    // The source consumption is 400 kg cereja each, but dossier attribution is
    // shipment-equivalent: each plot contributes 200 kg / 50% of the shipment.
    expect(result.contributions).toEqual([
      { plotId: 'pA', producerId: 'prA', deliveryId: 'dA', kg: '200', sharePct: '50' },
      { plotId: 'pB', producerId: 'prB', deliveryId: 'dB', kg: '200', sharePct: '50' },
    ]);
  });

  it('is deterministic: identical graphs allocate byte-identical results', () => {
    const graph = buildSimpleGraph({ deliveryKgs: [333, 667, 1000], yields: ['0.500000', '0.800000'] });
    const first = JSON.stringify(allocate(graph, 'ship-1'));
    for (let i = 0; i < 100; i += 1) {
      expect(JSON.stringify(allocate(graph, 'ship-1'))).toBe(first);
    }
  });

  it('orders contributions by delivery id regardless of input order', () => {
    const graph = buildSimpleGraph({ deliveryKgs: [10, 20, 30], yields: ['1.000000'] });
    const reversed: CustodyGraph = { ...graph, lotInputs: [...graph.lotInputs].reverse() };
    expect(allocate(reversed, 'ship-1').contributions.map((c) => c.deliveryId)).toEqual([
      'd000',
      'd001',
      'd002',
    ]);
  });

  it('refuses to allocate an unknown shipment', () => {
    const graph = buildSimpleGraph({ deliveryKgs: [10], yields: ['1.000000'] });
    expect(() => allocate(graph, 'ship-missing')).toThrow(/no shipment lines/);
  });

  it('blocks a shipped lot with no declared inputs as untraceable', () => {
    const graph: CustodyGraph = {
      deliveries: [],
      lots: [{ lotId: 'orphan', quantityKg: '100.000' }],
      lotInputs: [],
      shipmentLines: [
        { shipmentLineId: 'sl1', shipmentId: 'ship-1', lotId: 'orphan', quantityKg: '100.000' },
      ],
    };
    const violations = validateConservation(graph);
    expect(violations).toEqual([
      expect.objectContaining({ kind: 'untraceable_lot', subjectId: 'orphan' }),
    ]);
    expect(() => allocate(graph, 'ship-1')).toThrow(ConservationError);
  });

  it('blocks a positive lot whose inputs have zero total yield', () => {
    const graph: CustodyGraph = {
      deliveries: [
        { deliveryId: 'd1', plotId: 'p1', producerId: 'pr1', quantityKg: '100.000' },
      ],
      lots: [{ lotId: 'lot-1', quantityKg: '1.000' }],
      lotInputs: [
        { lotInputId: '1', lotId: 'lot-1', srcDeliveryId: 'd1', quantityKg: '100.000', yieldFactor: '0.000000' },
      ],
      shipmentLines: [
        { shipmentLineId: 'sl1', shipmentId: 'ship-1', lotId: 'lot-1', quantityKg: '1.000' },
      ],
    };
    expect(validateConservation(graph)).toEqual([
      expect.objectContaining({ kind: 'mass_created', subjectId: 'lot-1' }),
    ]);
    expect(() => allocate(graph, 'ship-1')).toThrow(ConservationError);
  });

  it('ignores a zero-yield edge and aggregates repeated delivery paths', () => {
    const graph: CustodyGraph = {
      deliveries: [
        { deliveryId: 'd1', plotId: 'p1', producerId: 'pr1', quantityKg: '200.000' },
      ],
      lots: [{ lotId: 'lot-1', quantityKg: '100.000' }],
      lotInputs: [
        {
          lotInputId: 'productive',
          lotId: 'lot-1',
          srcDeliveryId: 'd1',
          quantityKg: '100.000',
          yieldFactor: '1.000000',
        },
        {
          lotInputId: 'zero-yield',
          lotId: 'lot-1',
          srcDeliveryId: 'd1',
          quantityKg: '100.000',
          yieldFactor: '0.000000',
        },
      ],
      shipmentLines: [
        { shipmentLineId: 'sl1', shipmentId: 'ship-1', lotId: 'lot-1', quantityKg: '100.000' },
      ],
    };

    expect(allocate(graph, 'ship-1').contributions).toEqual([
      { plotId: 'p1', producerId: 'pr1', deliveryId: 'd1', kg: '100', sharePct: '100' },
    ]);
  });
});
