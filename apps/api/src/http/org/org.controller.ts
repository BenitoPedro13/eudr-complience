import { Controller } from '@nestjs/common';
import { TsRestHandler, tsRestHandler } from '@ts-rest/nest';
import { orgContract } from '@lastro/contracts';
import { OrgService } from './org.service';

/**
 * `OrgController` — thin HTTP adapter over `OrgService`.
 *
 * Per §3.2: controllers contain no domain logic. Each handler resolves the
 * service, returns its result in the ts-rest envelope, and that is all.
 */
@Controller()
export class OrgController {
  constructor(private readonly orgService: OrgService) {}

  @TsRestHandler(orgContract)
  handler() {
    return tsRestHandler(orgContract, {
      listOrgs: async () => {
        const orgs = await this.orgService.list();
        return { status: 200 as const, body: orgs };
      },

      createOrg: async ({ body }) => {
        try {
          const org = await this.orgService.create(body);
          return { status: 201 as const, body: org };
        } catch (err: unknown) {
          // Drizzle wraps the postgres driver error in DrizzleQueryError, so
          // the PG error code is on err.cause, not on err itself.
          const pgCode =
            (err as { code?: string }).code ??
            ((err as { cause?: { code?: string } }).cause?.code);

          if (pgCode === '23505') {
            return {
              status: 409 as const,
              body: { message: `CNPJ '${body.cnpj ?? ''}' already registered` },
            };
          }
          throw err;
        }
      },

      getOrg: async ({ params: { orgId } }) => {
        const org = await this.orgService.findById(orgId);
        if (!org) {
          return { status: 404 as const, body: { message: 'Not found' } };
        }
        return { status: 200 as const, body: org };
      },
    });
  }
}
