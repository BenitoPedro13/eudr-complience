import { Injectable, Inject } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DB } from '@lastro/core';

type SqlExecutor = { execute(query: unknown): Promise<unknown[]> };
import type { Plot, CreatePlot } from '@lastro/contracts';

/**
 * `PlotService` — individual plot CRUD.
 *
 * A plot is the smallest legally-significant agricultural unit: a contiguous
 * area of one commodity within one property. Each plot accumulates ordered
 * `plot_geometry` versions as its boundary is captured or refined. The plot
 * itself holds no geometry — that is in `plot_geometry`.
 *
 * Schema: `public.plot` — migration 0000.
 */
@Injectable()
export class PlotService {
  constructor(@Inject(DB) private readonly db: SqlExecutor) {}

  async list(orgId: string, propertyId: string): Promise<Plot[]> {
    const rows = await this.db.execute(sql`
      SELECT
        id::text,
        org_id::text      AS "orgId",
        property_id::text AS "propertyId",
        name,
        commodity,
        created_at        AS "createdAt"
      FROM plot
      WHERE property_id = ${propertyId}::uuid
        AND org_id = ${orgId}::uuid
        AND deleted_at IS NULL
      ORDER BY created_at DESC
    `) as unknown[];
    return rows as Plot[];
  }

  async findById(
    orgId: string,
    propertyId: string,
    plotId: string,
  ): Promise<Plot | null> {
    const rows = await this.db.execute(sql`
      SELECT
        id::text,
        org_id::text      AS "orgId",
        property_id::text AS "propertyId",
        name,
        commodity,
        created_at        AS "createdAt"
      FROM plot
      WHERE id = ${plotId}::uuid
        AND property_id = ${propertyId}::uuid
        AND org_id = ${orgId}::uuid
        AND deleted_at IS NULL
    `) as unknown[];
    return (rows[0] as Plot) ?? null;
  }

  async propertyExists(orgId: string, propertyId: string): Promise<boolean> {
    const rows = await this.db.execute(sql`
      SELECT 1 FROM property
      WHERE id = ${propertyId}::uuid
        AND org_id = ${orgId}::uuid
        AND deleted_at IS NULL
    `) as unknown[];
    return rows.length > 0;
  }

  async create(
    orgId: string,
    propertyId: string,
    input: CreatePlot,
  ): Promise<Plot> {
    const rows = await this.db.execute(sql`
      INSERT INTO plot (org_id, property_id, name, commodity)
      VALUES (
        ${orgId}::uuid,
        ${propertyId}::uuid,
        ${input.name},
        ${input.commodity}::commodity
      )
      RETURNING
        id::text,
        org_id::text      AS "orgId",
        property_id::text AS "propertyId",
        name,
        commodity,
        created_at        AS "createdAt"
    `) as unknown[];
    return rows[0] as Plot;
  }
}
