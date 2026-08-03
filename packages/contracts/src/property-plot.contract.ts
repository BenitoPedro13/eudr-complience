import { initContract } from "@ts-rest/core";
import { z } from "zod";

const c = initContract();

// ---------------------------------------------------------------------------
// Property
// ---------------------------------------------------------------------------

export const PropertySchema = z.object({
  id: z.string().uuid(),
  orgId: z.string().uuid(),
  producerId: z.string().uuid().nullable(),
  name: z.string().min(1).max(255),
  carCode: z.string().nullable(),
  municipioIbge: z.string().length(7).nullable(),
  uf: z.string().length(2).nullable(),
  createdAt: z.string().datetime(),
});

export type Property = z.infer<typeof PropertySchema>;

export const CreatePropertySchema = z.object({
  name: z.string().min(1).max(255),
  carCode: z.string().optional().nullable(),
  municipioIbge: z.string().length(7).optional().nullable(),
  uf: z.string().length(2).optional().nullable(),
  producerId: z.string().uuid().optional().nullable(),
});

export type CreateProperty = z.infer<typeof CreatePropertySchema>;

// ---------------------------------------------------------------------------
// Plot
// ---------------------------------------------------------------------------

export const CommoditySchema = z.enum([
  "coffee",
  "cocoa",
  "soy",
  "cattle",
  "palm",
  "rubber",
  "wood",
]);

export type Commodity = z.infer<typeof CommoditySchema>;

export const PlotSchema = z.object({
  id: z.string().uuid(),
  orgId: z.string().uuid(),
  propertyId: z.string().uuid(),
  name: z.string().min(1).max(255),
  commodity: CommoditySchema,
  createdAt: z.string().datetime(),
});

export type Plot = z.infer<typeof PlotSchema>;

export const CreatePlotSchema = z.object({
  name: z.string().min(1).max(255),
  commodity: CommoditySchema,
});

export type CreatePlot = z.infer<typeof CreatePlotSchema>;

// ---------------------------------------------------------------------------
// Contracts
// ---------------------------------------------------------------------------

/**
 * Property contract (§4.1 — farms / rural properties owned by producers).
 *
 * Properties are scoped to an org. A property may have a CAR code, which is
 * the primary join key used in §4.3 (CAR reconciliation).
 */
export const propertyContract = c.router({
  listProperties: {
    method: "GET",
    path: "/orgs/:orgId/properties",
    pathParams: z.object({ orgId: z.string().uuid() }),
    responses: { 200: z.array(PropertySchema) },
    summary: "List all properties for an org.",
  },

  createProperty: {
    method: "POST",
    path: "/orgs/:orgId/properties",
    pathParams: z.object({ orgId: z.string().uuid() }),
    body: CreatePropertySchema,
    responses: {
      201: PropertySchema,
      404: z.object({ message: z.string() }),
    },
    summary: "Create a new property under an org.",
  },

  getProperty: {
    method: "GET",
    path: "/orgs/:orgId/properties/:propertyId",
    pathParams: z.object({
      orgId: z.string().uuid(),
      propertyId: z.string().uuid(),
    }),
    responses: {
      200: PropertySchema,
      404: z.object({ message: z.string() }),
    },
    summary: "Get a single property by ID.",
  },
});

/**
 * Plot contract (§4.1 — individual plots within a property, by commodity).
 *
 * Plots are child resources of properties. Each plot tracks one commodity and
 * accumulates `plot_geometry` versions over time (each ingest or edit creates a
 * new version row).
 */
export const plotContract = c.router({
  listPlots: {
    method: "GET",
    path: "/orgs/:orgId/properties/:propertyId/plots",
    pathParams: z.object({
      orgId: z.string().uuid(),
      propertyId: z.string().uuid(),
    }),
    responses: { 200: z.array(PlotSchema) },
    summary: "List all plots for a property.",
  },

  createPlot: {
    method: "POST",
    path: "/orgs/:orgId/properties/:propertyId/plots",
    pathParams: z.object({
      orgId: z.string().uuid(),
      propertyId: z.string().uuid(),
    }),
    body: CreatePlotSchema,
    responses: {
      201: PlotSchema,
      404: z.object({ message: z.string() }),
    },
    summary: "Create a new plot under a property.",
  },

  getPlot: {
    method: "GET",
    path: "/orgs/:orgId/properties/:propertyId/plots/:plotId",
    pathParams: z.object({
      orgId: z.string().uuid(),
      propertyId: z.string().uuid(),
      plotId: z.string().uuid(),
    }),
    responses: {
      200: PlotSchema,
      404: z.object({ message: z.string() }),
    },
    summary: "Get a single plot by ID.",
  },
});
