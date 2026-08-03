import { Controller } from '@nestjs/common';
import { TsRestHandler, tsRestHandler } from '@ts-rest/nest';
import { plotGeometryContract } from '@lastro/contracts';
import { PlotGeometryService } from './plot-geometry.service';

@Controller()
export class PlotGeometryController {
  constructor(private readonly plotGeometryService: PlotGeometryService) {}

  @TsRestHandler(plotGeometryContract)
  handler() {
    return tsRestHandler(plotGeometryContract, {
      addGeometry: async ({ params: { orgId, propertyId, plotId }, body }) => {
        const exists = await this.plotGeometryService.plotExists(
          orgId,
          propertyId,
          plotId,
        );
        if (!exists) {
          return { status: 404 as const, body: { message: 'Plot not found' } };
        }

        const result = await this.plotGeometryService.add(orgId, plotId, body);
        if (result.rejected || !result.outcome) {
          return {
            status: 422 as const,
            body: {
              message: result.message ?? 'Geometry rejected',
              status: 'rejected' as const,
            },
          };
        }

        return { status: 201 as const, body: result.outcome };
      },

      getLatestGeometry: async ({ params: { orgId, propertyId, plotId } }) => {
        const exists = await this.plotGeometryService.plotExists(
          orgId,
          propertyId,
          plotId,
        );
        if (!exists) {
          return { status: 404 as const, body: { message: 'Plot not found' } };
        }

        const geometry = await this.plotGeometryService.getLatest(
          orgId,
          plotId,
        );
        if (!geometry) {
          return {
            status: 404 as const,
            body: { message: 'No geometry found' },
          };
        }

        return { status: 200 as const, body: geometry };
      },
    });
  }
}
