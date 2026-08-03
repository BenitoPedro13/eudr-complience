import { Injectable, Inject } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DB } from '@lastro/core';

type SqlExecutor = { execute(query: unknown): Promise<unknown[]> };
import type { Property, CreateProperty } from '@lastro/contracts';

/**
 * `PropertyService` — rural property CRUD.
 *
 * A property (fazenda / propriedade rural) is the physical farm. It may have
 * a CAR code, which is the primary join key for §4.3 CAR reconciliation. It
 * belongs to exactly one org and optionally one producer.
 *
 * Schema: `public.property` — migration 0000.
 */
@Injectable()
export class PropertyService {
  constructor(@Inject(DB) private readonly db: SqlExecutor) {}

  async list(orgId: string): Promise<Property[]> {
    const rows = await this.db.execute(sql`
      SELECT
        id::text,
        org_id::text          AS "orgId",
        producer_id::text     AS "producerId",
        name,
        car_code              AS "carCode",
        municipio_ibge        AS "municipioIbge",
        uf,
        created_at            AS "createdAt"
      FROM property
      WHERE org_id = ${orgId}::uuid
        AND deleted_at IS NULL
      ORDER BY created_at DESC
    `) as unknown[];
    return rows as Property[];
  }

  async findById(orgId: string, propertyId: string): Promise<Property | null> {
    const rows = await this.db.execute(sql`
      SELECT
        id::text,
        org_id::text          AS "orgId",
        producer_id::text     AS "producerId",
        name,
        car_code              AS "carCode",
        municipio_ibge        AS "municipioIbge",
        uf,
        created_at            AS "createdAt"
      FROM property
      WHERE id = ${propertyId}::uuid
        AND org_id = ${orgId}::uuid
        AND deleted_at IS NULL
    `) as unknown[];
    return (rows[0] as Property) ?? null;
  }

  async orgExists(orgId: string): Promise<boolean> {
    const rows = await this.db.execute(sql`
      SELECT 1 FROM organization WHERE id = ${orgId}::uuid AND deleted_at IS NULL
    `) as unknown[];
    return rows.length > 0;
  }

  async create(orgId: string, input: CreateProperty): Promise<Property> {
    const rows = await this.db.execute(sql`
      INSERT INTO property (org_id, name, car_code, municipio_ibge, uf, producer_id)
      VALUES (
        ${orgId}::uuid,
        ${input.name},
        ${input.carCode ?? null},
        ${input.municipioIbge ?? null},
        ${input.uf ?? null},
        ${input.producerId ?? null}::uuid
      )
      RETURNING
        id::text,
        org_id::text          AS "orgId",
        producer_id::text     AS "producerId",
        name,
        car_code              AS "carCode",
        municipio_ibge        AS "municipioIbge",
        uf,
        created_at            AS "createdAt"
    `) as unknown[];
    return rows[0] as Property;
  }
}
