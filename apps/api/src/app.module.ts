import { Module } from '@nestjs/common';
import { DbModule } from '@lastro/core';
import { HealthController } from './health/health.controller';
import { OrgModule } from './http/org/org.module';
import { PropertyModule } from './http/property/property.module';
import { PlotModule } from './http/plot/plot.module';
import { PlotGeometryModule } from './http/plot-geometry/plot-geometry.module';

/**
 * Root application module for `apps/api`.
 *
 * `DbModule` is imported once here; because it is `@Global()`, its `DB`
 * provider becomes available throughout the application without each feature
 * module needing to import `DbModule` explicitly. See §3.2 and `DbModule`'s
 * own JSDoc for the rationale.
 *
 * Domain modules from `packages/core` are imported directly when they expose
 * services the API controllers need. Thin controllers (§3.2) live in
 * `src/http/` and are grouped by domain — one sub-directory per resource.
 */
@Module({
  imports: [
    DbModule,        // @Global() — makes DB injectable everywhere in this app
    OrgModule,       // POST /orgs, GET /orgs, GET /orgs/:orgId
    PropertyModule,  // POST /orgs/:orgId/properties, GET /orgs/:orgId/properties, GET /orgs/:orgId/properties/:propertyId
    PlotModule,          // POST /orgs/:orgId/properties/:propertyId/plots, ...
    PlotGeometryModule,  // POST /orgs/:orgId/properties/:propertyId/plots/:plotId/geometries
  ],
  controllers: [HealthController],
  providers: [],
})
export class AppModule {}
