import { Controller } from '@nestjs/common';
import { healthContract } from '@lastro/contracts';
import { TsRestHandler, tsRestHandler } from '@ts-rest/nest';

@Controller()
export class HealthController {
  @TsRestHandler(healthContract)
  handler() {
    return tsRestHandler(healthContract, {
      getHealth: () =>
        Promise.resolve({
          status: 200,
          body: {
            status: 'ok' as const,
            timestamp: new Date().toISOString(),
          },
        }),
    });
  }
}
