import { initContract } from "@ts-rest/core";
import { z } from "zod";

const c = initContract();

// ---------------------------------------------------------------------------
// Shared shapes
// ---------------------------------------------------------------------------

export const OrgTypeSchema = z.enum([
  "cooperativa",
  "exportador",
  "trader",
  "importador_ue",
  "outro",
]);

export type OrgType = z.infer<typeof OrgTypeSchema>;

/**
 * Wire-format shape returned by the API.
 * Mirrors the `public.organization` table from migration 0000.
 */
export const OrgSchema = z.object({
  id: z.string().uuid(),
  legalName: z.string().min(1).max(255),
  tradeName: z.string().max(255).nullable(),
  cnpj: z.string().length(14).nullable(),
  orgType: OrgTypeSchema,
  country: z.string().length(2),
  locale: z.string(),
  createdAt: z.string().datetime(),
});

export type Org = z.infer<typeof OrgSchema>;

export const CreateOrgSchema = z.object({
  legalName: z.string().min(1).max(255),
  tradeName: z.string().max(255).optional().nullable(),
  cnpj: z.string().length(14).optional().nullable(),
  orgType: OrgTypeSchema,
  country: z.string().length(2).default("BR"),
  locale: z.string().default("pt-BR"),
});

export type CreateOrg = z.infer<typeof CreateOrgSchema>;

// ---------------------------------------------------------------------------
// Contract
// ---------------------------------------------------------------------------

/**
 * Organization management contract (§4 tenant scope).
 *
 * Organizations are the top-level tenant. Every other resource is scoped to
 * exactly one org. In v0 there is no auth (D-26/D-27 spike); all endpoints
 * are open. The DB schema is owned by `packages/db` migration 0000.
 */
export const orgContract = c.router({
  listOrgs: {
    method: "GET",
    path: "/orgs",
    responses: {
      200: z.array(OrgSchema),
    },
    summary: "List all organizations (platform-admin only in v0).",
  },

  createOrg: {
    method: "POST",
    path: "/orgs",
    body: CreateOrgSchema,
    responses: {
      201: OrgSchema,
      409: z.object({ message: z.string() }),
    },
    summary: "Create a new organization.",
  },

  getOrg: {
    method: "GET",
    path: "/orgs/:orgId",
    pathParams: z.object({ orgId: z.string().uuid() }),
    responses: {
      200: OrgSchema,
      404: z.object({ message: z.string() }),
    },
    summary: "Get a single organization by ID.",
  },
});
