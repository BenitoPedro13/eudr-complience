/**
 * Mass balance and chain-of-custody allocation — §4.4.4.
 *
 * Pure arithmetic over a DAG. Zero geometry, zero I/O: the caller loads the
 * rows (`packages/core`) and passes them in, which is what keeps this package
 * runnable in the browser and in React Native.
 *
 * Money-precision rule (§4.4.4): all arithmetic in decimal, never JS `number`,
 * rounding only at presentation. Quantities cross this boundary as decimal
 * strings — exactly what Drizzle returns for a `numeric` column.
 */

import { Decimal } from 'decimal.js';

// `numeric(14,3)` needs 17 significant digits; yield_factor is numeric(8,6).
// 40 gives ample headroom for intermediate products without ever rounding
// inside the allocation walk.
const PreciseDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_EVEN,
});

/** kg, decimal string. Never a JS number. */
export type Kg = string;
/** Dimensionless multiplier, decimal string. `output_kg = input_kg × yield_factor`. */
export type YieldFactor = string;

export interface Delivery {
  readonly deliveryId: string;
  readonly plotId: string;
  readonly producerId: string;
  readonly quantityKg: Kg;
}

export interface Lot {
  readonly lotId: string;
  readonly quantityKg: Kg;
}

/**
 * One edge of the custody DAG. `one_source` in the schema guarantees exactly
 * one of `srcDeliveryId` / `srcLotId` is set; this module re-checks it because
 * a violated assumption here silently misallocates mass.
 */
export interface LotInputEdge {
  readonly lotInputId: string;
  readonly lotId: string;
  readonly srcDeliveryId?: string;
  readonly srcLotId?: string;
  readonly quantityKg: Kg;
  readonly yieldFactor: YieldFactor;
}

export interface ShipmentLine {
  readonly shipmentLineId: string;
  readonly shipmentId: string;
  readonly lotId: string;
  readonly quantityKg: Kg;
}

export interface CustodyGraph {
  readonly deliveries: readonly Delivery[];
  readonly lots: readonly Lot[];
  readonly lotInputs: readonly LotInputEdge[];
  readonly shipmentLines: readonly ShipmentLine[];
}

export type ViolationKind =
  | 'mass_created'          // Σ(input × yield) < lot.quantity_kg
  | 'delivery_overdrawn'    // Σ(draws on a delivery) > delivery.quantity_kg
  | 'lot_overdrawn'         // Σ(shipment lines + downstream inputs) > lot.quantity_kg
  | 'untraceable_lot'       // a consumed/shipped lot has no declared inputs
  | 'unknown_source'        // edge references a lot/delivery not in the graph
  | 'malformed_edge';       // not exactly one source

export interface ConservationViolation {
  readonly kind: ViolationKind;
  /** The lot or delivery the violation is attributed to. Named, never anonymous. */
  readonly subjectId: string;
  readonly expectedKg: Kg;
  readonly actualKg: Kg;
  readonly detail: string;
}

export interface Contribution {
  readonly plotId: string;
  readonly producerId: string;
  readonly deliveryId: string;
  readonly kg: Kg;
  /** Share of the shipment quantity, percent, decimal string. */
  readonly sharePct: string;
}

export interface AllocationResult {
  readonly shipmentId: string;
  readonly shipmentQuantityKg: Kg;
  readonly contributions: readonly Contribution[];
}

/** I5 violation: `lot_input` must be acyclic. */
export class CycleError extends Error {
  readonly cycle: readonly string[];
  constructor(cycle: readonly string[]) {
    super(`lot_input graph contains a cycle: ${cycle.join(' -> ')}`);
    this.name = 'CycleError';
    this.cycle = cycle;
  }
}

/** I6 violation: dossier generation is blocked (AC-4.8). */
export class ConservationError extends Error {
  readonly violations: readonly ConservationViolation[];
  constructor(violations: readonly ConservationViolation[]) {
    const first = violations[0];
    super(
      `volume conservation failed for ${violations.length} subject(s); ` +
        `first: ${first?.kind} on ${first?.subjectId}`,
    );
    this.name = 'ConservationError';
    this.violations = violations;
  }
}

const d = (value: string): Decimal => new PreciseDecimal(value);
/** Database-shaped kg quantity for conservation diagnostics. */
const kg = (value: Decimal): Kg => value.toFixed(3);
/** Allocation outputs remain unrounded; presentation code owns rounding. */
const exact = (value: Decimal): string => value.toString();

// ---------------------------------------------------------------------------
// Topological order — I5 / AC-4.9
// ---------------------------------------------------------------------------

/**
 * Lot ids in dependency order: a lot appears after every lot it consumes.
 * Throws `CycleError` naming the cycle. Iterative DFS — a deep custody chain
 * must not blow the JS stack.
 */
export function topologicalOrder(graph: CustodyGraph): string[] {
  const consumesFrom = new Map<string, string[]>();
  for (const lot of graph.lots) consumesFrom.set(lot.lotId, []);
  for (const edge of graph.lotInputs) {
    if (edge.srcLotId === undefined) continue;
    const list = consumesFrom.get(edge.lotId);
    if (list === undefined) continue; // unknown lot; reported by validateConservation
    list.push(edge.srcLotId);
  }

  const WHITE = 0, GREY = 1, BLACK = 2;
  const colour = new Map<string, number>();
  for (const lot of graph.lots) colour.set(lot.lotId, WHITE);
  const order: string[] = [];

  for (const root of graph.lots) {
    if (colour.get(root.lotId) !== WHITE) continue;
    // stack frames: (node, index of next child to visit), plus the active path
    const stack: { node: string; next: number }[] = [{ node: root.lotId, next: 0 }];
    const path: string[] = [root.lotId];
    colour.set(root.lotId, GREY);

    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      const children = consumesFrom.get(frame.node) ?? [];
      if (frame.next < children.length) {
        const child = children[frame.next]!;
        frame.next += 1;
        const childColour = colour.get(child);
        if (childColour === undefined) continue; // dangling source lot
        if (childColour === GREY) {
          const start = path.indexOf(child);
          throw new CycleError([...path.slice(start), child]);
        }
        if (childColour === WHITE) {
          colour.set(child, GREY);
          stack.push({ node: child, next: 0 });
          path.push(child);
        }
      } else {
        colour.set(frame.node, BLACK);
        order.push(frame.node);
        stack.pop();
        path.pop();
      }
    }
  }

  return order;
}

// ---------------------------------------------------------------------------
// Conservation — I6 / AC-4.8
// ---------------------------------------------------------------------------

/**
 * The §4.4.4 checks plus the explicit no-untraceable-allocation guard, minus
 * acyclicity (see `topologicalOrder`).
 * Returns every violation found; never throws, so a UI can show them all.
 */
export function validateConservation(graph: CustodyGraph): ConservationViolation[] {
  const violations: ConservationViolation[] = [];
  const lotById = new Map(graph.lots.map((l) => [l.lotId, l]));
  const deliveryById = new Map(graph.deliveries.map((x) => [x.deliveryId, x]));

  const producedInto = new Map<string, Decimal>();   // lotId -> Σ(input × yield)
  const drawnFromDelivery = new Map<string, Decimal>();
  const drawnFromLot = new Map<string, Decimal>();

  for (const edge of graph.lotInputs) {
    const sources = [edge.srcDeliveryId, edge.srcLotId].filter((s) => s !== undefined);
    if (sources.length !== 1) {
      violations.push({
        kind: 'malformed_edge',
        subjectId: edge.lotInputId,
        expectedKg: '1',
        actualKg: String(sources.length),
        detail: 'lot_input must reference exactly one of src_delivery_id / src_lot_id',
      });
      continue;
    }
    if (!lotById.has(edge.lotId)) {
      violations.push({
        kind: 'unknown_source',
        subjectId: edge.lotId,
        expectedKg: '0',
        actualKg: edge.quantityKg,
        detail: `lot_input ${edge.lotInputId} targets a lot absent from the graph`,
      });
      continue;
    }

    const qty = d(edge.quantityKg);
    const produced = qty.mul(d(edge.yieldFactor));
    producedInto.set(
      edge.lotId,
      (producedInto.get(edge.lotId) ?? new PreciseDecimal(0)).plus(produced),
    );

    if (edge.srcDeliveryId !== undefined) {
      if (!deliveryById.has(edge.srcDeliveryId)) {
        violations.push({
          kind: 'unknown_source',
          subjectId: edge.srcDeliveryId,
          expectedKg: '0',
          actualKg: edge.quantityKg,
          detail: `lot_input ${edge.lotInputId} draws on a delivery absent from the graph`,
        });
        continue;
      }
      drawnFromDelivery.set(
        edge.srcDeliveryId,
        (drawnFromDelivery.get(edge.srcDeliveryId) ?? new PreciseDecimal(0)).plus(qty),
      );
    } else if (edge.srcLotId !== undefined) {
      if (!lotById.has(edge.srcLotId)) {
        violations.push({
          kind: 'unknown_source',
          subjectId: edge.srcLotId,
          expectedKg: '0',
          actualKg: edge.quantityKg,
          detail: `lot_input ${edge.lotInputId} draws on a lot absent from the graph`,
        });
        continue;
      }
      drawnFromLot.set(
        edge.srcLotId,
        (drawnFromLot.get(edge.srcLotId) ?? new PreciseDecimal(0)).plus(qty),
      );
    }
  }

  // Σ(shipment_line) per lot, folded into the lot-overdrawn check.
  const shippedFromLot = new Map<string, Decimal>();
  for (const line of graph.shipmentLines) {
    if (!lotById.has(line.lotId)) {
      violations.push({
        kind: 'unknown_source',
        subjectId: line.lotId,
        expectedKg: '0',
        actualKg: line.quantityKg,
        detail: `shipment_line ${line.shipmentLineId} references a lot absent from the graph`,
      });
      continue;
    }
    shippedFromLot.set(
      line.lotId,
      (shippedFromLot.get(line.lotId) ?? new PreciseDecimal(0)).plus(d(line.quantityKg)),
    );
  }

  // No creation of mass: Σ(input × yield) ≥ lot.quantity_kg.
  for (const lot of graph.lots) {
    const produced = producedInto.get(lot.lotId);
    if (produced === undefined) continue; // a root lot with no declared inputs
    const declared = d(lot.quantityKg);
    if (produced.lessThan(declared)) {
      violations.push({
        kind: 'mass_created',
        subjectId: lot.lotId,
        expectedKg: kg(declared),
        actualKg: kg(produced),
        detail: 'lot declares more mass than its inputs can produce',
      });
    }
  }

  // No double-spending a delivery.
  for (const [deliveryId, drawn] of drawnFromDelivery) {
    const available = d(deliveryById.get(deliveryId)!.quantityKg);
    if (drawn.greaterThan(available)) {
      violations.push({
        kind: 'delivery_overdrawn',
        subjectId: deliveryId,
        expectedKg: kg(available),
        actualKg: kg(drawn),
        detail: 'delivery is consumed by lot_input beyond its delivered quantity',
      });
    }
  }

  // No double-spending a lot downstream.
  for (const lot of graph.lots) {
    const drawn = (drawnFromLot.get(lot.lotId) ?? new PreciseDecimal(0)).plus(
      shippedFromLot.get(lot.lotId) ?? new PreciseDecimal(0),
    );
    if (drawn.isZero()) continue;
    if (!producedInto.has(lot.lotId)) {
      violations.push({
        kind: 'untraceable_lot',
        subjectId: lot.lotId,
        expectedKg: kg(drawn),
        actualKg: '0.000',
        detail: 'lot is consumed or shipped but has no declared lot_input rows',
      });
      continue;
    }
    const available = d(lot.quantityKg);
    if (drawn.greaterThan(available)) {
      violations.push({
        kind: 'lot_overdrawn',
        subjectId: lot.lotId,
        expectedKg: kg(available),
        actualKg: kg(drawn),
        detail: 'lot is consumed downstream and by shipment lines beyond its quantity',
      });
    }
  }

  return violations;
}

// ---------------------------------------------------------------------------
// Allocation — AC-4.7
// ---------------------------------------------------------------------------

/**
 * Backward proportional allocation from `shipment_line` through lots to
 * deliveries to plots (§4.4.4).
 *
 * Refuses to run on a cyclic graph (`CycleError`, I5/AC-4.9) or on a graph with
 * conservation violations (`ConservationError`, I6/AC-4.8) — a shipment whose
 * lots do not balance cannot produce a dossier.
 *
 * Each lot distributes what it owes across its inputs in proportion to the
 * *produced* mass of each edge (`quantity_kg × yield_factor`), so the yield
 * factor affects the split exactly as it affects the mass.
 */
export function allocate(graph: CustodyGraph, shipmentId: string): AllocationResult {
  topologicalOrder(graph); // throws CycleError

  const violations = validateConservation(graph);
  if (violations.length > 0) throw new ConservationError(violations);

  const lines = graph.shipmentLines.filter((l) => l.shipmentId === shipmentId);
  if (lines.length === 0) {
    throw new Error(`shipment ${shipmentId} has no shipment lines in the graph`);
  }

  const inputsByLot = new Map<string, LotInputEdge[]>();
  for (const edge of graph.lotInputs) {
    const list = inputsByLot.get(edge.lotId);
    if (list === undefined) inputsByLot.set(edge.lotId, [edge]);
    else list.push(edge);
  }
  const deliveryById = new Map(graph.deliveries.map((x) => [x.deliveryId, x]));

  /** deliveryId -> shipment-equivalent allocated kg. */
  const perDelivery = new Map<string, Decimal>();
  const total = lines.reduce((acc, l) => acc.plus(d(l.quantityKg)), new PreciseDecimal(0));

  // `sourceKg` is the quantity required in the current lot's units. It grows
  // while walking backwards through lossy processing. `shipmentKg` stays in
  // shipment units and is what the dossier attributes to each source plot.
  const work: { lotId: string; sourceKg: Decimal; shipmentKg: Decimal }[] = lines.map((l) => ({
    lotId: l.lotId,
    sourceKg: d(l.quantityKg),
    shipmentKg: d(l.quantityKg),
  }));

  while (work.length > 0) {
    const { lotId, sourceKg, shipmentKg } = work.pop()!;
    if (sourceKg.isZero()) continue;
    const edges = inputsByLot.get(lotId) ?? [];
    // validateConservation has already rejected an untraceable consumed lot.
    if (edges.length === 0) continue;

    const producedPerEdge = edges.map((e) => d(e.quantityKg).mul(d(e.yieldFactor)));
    const producedTotal = producedPerEdge.reduce((a, b) => a.plus(b), new PreciseDecimal(0));
    if (producedTotal.isZero()) continue;

    edges.forEach((edge, i) => {
      const edgeShare = producedPerEdge[i]!.div(producedTotal);
      // Required quantity in this lot's output units, then in source units.
      const outputShare = sourceKg.mul(edgeShare);
      const yieldFactor = d(edge.yieldFactor);
      const inputKg = yieldFactor.isZero()
        ? new PreciseDecimal(0)
        : outputShare.div(yieldFactor);
      // Attribution remains in shipment units even when source consumption
      // grows because processing lost mass.
      const attributedShipmentKg = shipmentKg.mul(edgeShare);

      if (edge.srcDeliveryId !== undefined) {
        perDelivery.set(
          edge.srcDeliveryId,
          (perDelivery.get(edge.srcDeliveryId) ?? new PreciseDecimal(0)).plus(
            attributedShipmentKg,
          ),
        );
      } else if (edge.srcLotId !== undefined) {
        work.push({
          lotId: edge.srcLotId,
          sourceKg: inputKg,
          shipmentKg: attributedShipmentKg,
        });
      }
    });
  }

  // Deterministic output order: by delivery id, so two runs over the same graph
  // produce byte-identical results (AC-3.7's sibling for custody).
  const contributions: Contribution[] = [...perDelivery.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([deliveryId, amount]) => {
      const delivery = deliveryById.get(deliveryId)!;
      return {
        plotId: delivery.plotId,
        producerId: delivery.producerId,
        deliveryId,
        kg: exact(amount),
        sharePct: total.isZero()
          ? exact(new PreciseDecimal(0))
          : exact(amount.div(total).mul(100)),
      };
    });

  return {
    shipmentId,
    shipmentQuantityKg: kg(total),
    contributions,
  };
}
