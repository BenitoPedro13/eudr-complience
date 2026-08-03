import { Injectable, Inject } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DB } from '@lastro/core';

type SqlExecutor = { execute(query: unknown): Promise<unknown[]> };
import type { Org, CreateOrg } from '@lastro/contracts';

/**
 * `OrgService` — tenant organization CRUD.
 *
 * Organizations are the root tenant scope. Every resource is scoped to exactly
 * one org via `org_id` foreign keys. In v0 there is no auth (D-26/D-27 spike
 * is deferred); all operations are open.
 *
 * Schema source: `packages/db` migration 0000, table `public.organization`.
 * Column names are snake_case in PG; we alias them to camelCase here so the
 * result rows conform to `Org` without an extra mapping step.
 */
@Injectable()
export class OrgService {
  constructor(@Inject(DB) private readonly db: SqlExecutor) {}

  // Reusable SELECT fragment.  All queries share this projection so the
  // column-to-field mapping is defined exactly once.
  private readonly SELECT = sql`
    SELECT
      id::text,
      legal_name     AS "legalName",
      trade_name     AS "tradeName",
      cnpj,
      org_type       AS "orgType",
      country,
      locale,
      created_at     AS "createdAt"
    FROM organization
  `;

  async list(): Promise<Org[]> {
    const rows = await this.db.execute(sql`
      ${this.SELECT}
      WHERE deleted_at IS NULL
      ORDER BY created_at DESC
    `);
    return rows as unknown as Org[];
  }

  async findById(id: string): Promise<Org | null> {
    const rows = await this.db.execute(sql`
      ${this.SELECT}
      WHERE id = ${id}::uuid AND deleted_at IS NULL
    `);
    return (rows[0] as unknown as Org) ?? null;
  }

  async create(input: CreateOrg): Promise<Org> {
    const rows = await this.db.execute(sql`
      INSERT INTO organization
        (legal_name, trade_name, cnpj, org_type, country, locale)
      VALUES
        (${input.legalName},
         ${input.tradeName ?? null},
         ${input.cnpj ?? null},
         ${input.orgType}::org_type,
         ${input.country},
         ${input.locale ?? 'pt-BR'})
      RETURNING
        id::text,
        legal_name  AS "legalName",
        trade_name  AS "tradeName",
        cnpj,
        org_type    AS "orgType",
        country,
        locale,
        created_at  AS "createdAt"
    `);
    return rows[0] as unknown as Org;
  }
}
