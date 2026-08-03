import { Controller } from '@nestjs/common';
import { TsRestHandler, tsRestHandler } from '@ts-rest/nest';
import { propertyContract } from '@lastro/contracts';
import { PropertyService } from './property.service';

@Controller()
export class PropertyController {
  constructor(private readonly propertyService: PropertyService) {}

  @TsRestHandler(propertyContract)
  handler() {
    return tsRestHandler(propertyContract, {
      listProperties: async ({ params: { orgId } }) => {
        const properties = await this.propertyService.list(orgId);
        return { status: 200 as const, body: properties };
      },

      createProperty: async ({ params: { orgId }, body }) => {
        const exists = await this.propertyService.orgExists(orgId);
        if (!exists) {
          return {
            status: 404 as const,
            body: { message: `org '${orgId}' not found` },
          };
        }
        const property = await this.propertyService.create(orgId, body);
        return { status: 201 as const, body: property };
      },

      getProperty: async ({ params: { orgId, propertyId } }) => {
        const property = await this.propertyService.findById(orgId, propertyId);
        if (!property) {
          return { status: 404 as const, body: { message: 'Not found' } };
        }
        return { status: 200 as const, body: property };
      },
    });
  }
}
