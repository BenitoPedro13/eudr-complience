import { initContract } from "@ts-rest/core";
import { z } from "zod";

const c = initContract();

// ---------------------------------------------------------------------------
// GeoJSON input (simplified — full RFC 7946 validation is in PostGIS)
// ---------------------------------------------------------------------------

const CoordinatesSchema = z.array(z.array(z.array(z.number())));

const GeoJsonPolygonSchema = z.object({
  type: z.literal("Polygon"),
  coordinates: z.array(z.array(z.array(z.number()))),
});

const GeoJsonMultiPolygonSchema = z.object({
  type: z.literal("MultiPolygon"),
  coordinates: z.array(CoordinatesSchema),
});

const GeoJsonGeometrySchema = z.discriminatedUnion("type", [
  GeoJsonPolygonSchema,
  GeoJsonMultiPolygonSchema,
]);

// ---------------------------------------------------------------------------
// Request / response shapes
// ---------------------------------------------------------------------------

export const AddPlotGeometrySchema = z.object({
  /**
   * GeoJSON geometry (Polygon or MultiPolygon) in EPSG:4326.
   * Must be the final, user-confirmed boundary — not a GPS trace in need of
   * field-side repair. The API runs §4.2 repair on it regardless.
   */
  geometry: GeoJsonGeometrySchema,

  /** EPSG code of the input CRS. Defaults to 4326. */
  sourceCrs: z.number().int().default(4326),

  /** ISO date the boundary was valid from (defaults to today). */
  validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export type AddPlotGeometry = z.infer<typeof AddPlotGeometrySchema>;

export const PlotGeometrySchema = z.object({
  id: z.string().uuid(),
  plotId: z.string().uuid(),
  orgId: z.string().uuid(),
  version: z.number().int(),

  /** Repair outcome: 'clean' | 'repaired' | 'rejected' */
  status: z.enum(["clean", "repaired", "rejected"]),

  wasRepaired: z.boolean(),
  repairAreaDeltaPct: z.number().nullable(),
  areaHaGeodesic: z.number().nullable(),
  vertexCount: z.number().int(),

  representation: z.string(),    // 'polygon' or 'point'
  source: z.string(),            // geometry_source enum value
  sourceCrs: z.number().int(),
  validFrom: z.string(),         // date string YYYY-MM-DD
  recordedAt: z.string().datetime(),
});

export type PlotGeometry = z.infer<typeof PlotGeometrySchema>;

// ---------------------------------------------------------------------------
// Contract
// ---------------------------------------------------------------------------

/**
 * Plot geometry contract (§4.2 — geometry pipeline entry point).
 *
 * Each POST creates a new versioned `plot_geometry` row. The repair pipeline
 * (§4.2.1) runs synchronously on the request path because it is a single
 * PostGIS CTE and completes in < 100 ms for any parcel-scale polygon.
 * Subdivision (`ST_Subdivide`) for spatial-index use is also synchronous.
 * Only satellite chip extraction (future, D-07) would move to the worker.
 */
export const plotGeometryContract = c.router({
  addGeometry: {
    method: "POST",
    path: "/orgs/:orgId/properties/:propertyId/plots/:plotId/geometries",
    pathParams: z.object({
      orgId: z.string().uuid(),
      propertyId: z.string().uuid(),
      plotId: z.string().uuid(),
    }),
    body: AddPlotGeometrySchema,
    responses: {
      201: PlotGeometrySchema,
      /** Geometry rejected by §4.2 decision table (area delta > 5%). */
      422: z.object({ message: z.string(), status: z.literal("rejected") }),
      404: z.object({ message: z.string() }),
    },
    summary: "Submit a boundary polygon for §4.2 repair and versioning.",
  },

  getLatestGeometry: {
    method: "GET",
    path: "/orgs/:orgId/properties/:propertyId/plots/:plotId/geometries/latest",
    pathParams: z.object({
      orgId: z.string().uuid(),
      propertyId: z.string().uuid(),
      plotId: z.string().uuid(),
    }),
    responses: {
      200: PlotGeometrySchema,
      404: z.object({ message: z.string() }),
    },
    summary: "Get the latest active geometry version for a plot.",
  },
});
