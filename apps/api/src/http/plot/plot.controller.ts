import { Controller } from '@nestjs/common';
import { TsRestHandler, tsRestHandler } from '@ts-rest/nest';
import { plotContract } from '@lastro/contracts';
import { PlotService } from './plot.service';

@Controller()
export class PlotController {
  constructor(private readonly plotService: PlotService) {}

  @TsRestHandler(plotContract)
  handler() {
    return tsRestHandler(plotContract, {
      listPlots: async ({ params: { orgId, propertyId } }) => {
        const plots = await this.plotService.list(orgId, propertyId);
        return { status: 200 as const, body: plots };
      },

      createPlot: async ({ params: { orgId, propertyId }, body }) => {
        const exists = await this.plotService.propertyExists(orgId, propertyId);
        if (!exists) {
          return {
            status: 404 as const,
            body: {
              message: `property '${propertyId}' not found in org '${orgId}'`,
            },
          };
        }
        const plot = await this.plotService.create(orgId, propertyId, body);
        return { status: 201 as const, body: plot };
      },

      getPlot: async ({ params: { orgId, propertyId, plotId } }) => {
        const plot = await this.plotService.findById(orgId, propertyId, plotId);
        if (!plot) {
          return { status: 404 as const, body: { message: 'Not found' } };
        }
        return { status: 200 as const, body: plot };
      },
    });
  }
}
