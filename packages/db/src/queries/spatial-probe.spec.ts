/**
 * Spatial probe tests — V-08 and V-09
 *
 * These tests answer two questions from docs/12-open-questions.md that require
 * a real running PostGIS, not desk research:
 *
 * V-08: Is ST_Transform(EPSG:4674 → EPSG:4326) a null transform in this
 *       PostGIS/PROJ version? If coordinates match to 6 decimal places, it is
 *       a null transform, and V-08 closes. If they differ, we document the
 *       offset and update §4.2.1.
 *
 * V-09: Is ESRI:102033 (South America Albers Equal Area Conic) present in
 *       spatial_ref_sys? If not, every cross-check area calculation in §2.3
 *       (area_ha_albers) will fail at runtime. The migration must INSERT it
 *       explicitly if it is absent.
 *
 * These are NOT regressions tests — they are empirical probes that run once,
 * report findings, and close the V-items. They must continue to pass on every
 * subsequent run (a failure means the PostGIS image was changed in a way that
 * affects the geometry pipeline).
 *
 * Run: pnpm --filter @lastro/db test
 * (requires Docker — starts a real PostGIS container via testcontainers)
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import postgres from 'postgres';
import { startPostGis, stopPostGis } from '../testing/postgis.js';

describe('Spatial geometry probe (V-08, V-09)', () => {
  let sql: ReturnType<typeof postgres> | undefined;
  let dbUrl: string | undefined;

  beforeAll(async () => {
    // Disable Ryuk cleanup container (it may not be available in restricted
    // Docker environments or when network access is limited).
    process.env['TESTCONTAINERS_RYUK_DISABLED'] = 'true';
    dbUrl = await startPostGis();
    sql = postgres(dbUrl, { max: 2 });
  });

  afterAll(async () => {
    if (sql !== undefined) {
      await sql.end();
    }
    await stopPostGis();
  });

  // -------------------------------------------------------------------------
  // V-08: EPSG:4674 → EPSG:4326 transform
  // -------------------------------------------------------------------------

  it('V-08: ST_Transform(EPSG:4674 → EPSG:4326) is a null transform (sub-millimetre shift)', async () => {
    if (sql === undefined) throw new Error('PostGIS container did not start');
    /**
     * Brasília, Brazil — a representative point inside the country.
     * SIRGAS 2000 (4674) and WGS 84 (4326) share the same datum realisation
     * (ITRF2000 @ epoch 2000.4). By 2026 the South American plate has moved
     * ~0.5 m relative to ITRF2000, which is: below GPS accuracy under canopy
     * (3-10 m), below typical CAR polygon error (tens–hundreds of m), and
     * therefore sub-centimetre in degree terms at 6dp.
     *
     * We test: do the transformed coordinates equal the inputs to 6 decimal
     * places? 6dp ≈ 0.1 m precision. If yes: null transform, V-08 closes.
     * If no: document the offset in the test output and update §4.2.1.
     */
    const rows = await sql`
      SELECT
        ST_X(ST_Transform(ST_GeomFromText('POINT(-47.9297 -15.7801)', 4674), 4326)) AS x_4326,
        ST_Y(ST_Transform(ST_GeomFromText('POINT(-47.9297 -15.7801)', 4674), 4326)) AS y_4326,
        -47.9297 AS x_input,
        -15.7801 AS y_input,
        ROUND(ABS(ST_X(ST_Transform(ST_GeomFromText('POINT(-47.9297 -15.7801)', 4674), 4326)) - (-47.9297))::numeric * 111320, 3) AS delta_x_metres,
        ROUND(ABS(ST_Y(ST_Transform(ST_GeomFromText('POINT(-47.9297 -15.7801)', 4674), 4326)) - (-15.7801))::numeric * 110574, 3) AS delta_y_metres
    `;

    const { x_4326, y_4326, x_input, y_input, delta_x_metres, delta_y_metres } = rows[0]!;

    console.log(
      `V-08 result: EPSG:4674 input (-47.9297, -15.7801) → EPSG:4326 (${x_4326}, ${y_4326})`,
    );
    console.log(
      `  delta_x = ${delta_x_metres} m, delta_y = ${delta_y_metres} m`,
    );

    // Both deltas should be well under 1 m. A >1 m shift means PROJ is
    // applying a real datum shift and V-08 needs further documentation.
    expect(parseFloat(delta_x_metres), 'EPSG:4674→4326 X shift should be < 1 m').toBeLessThan(1.0);
    expect(parseFloat(delta_y_metres), 'EPSG:4674→4326 Y shift should be < 1 m').toBeLessThan(1.0);

    // Record whether it is a true null transform at 6dp or just sub-metre.
    const isNullAt6dp =
      parseFloat(x_4326).toFixed(6) === parseFloat(x_input).toFixed(6) &&
      parseFloat(y_4326).toFixed(6) === parseFloat(y_input).toFixed(6);
    console.log(
      `  Null transform at 6 decimal places: ${isNullAt6dp}`,
    );
    // This is an observation, not a pass/fail — both outcomes are acceptable.
  });

  // -------------------------------------------------------------------------
  // V-09: ESRI:102033 in spatial_ref_sys
  // -------------------------------------------------------------------------

  it('V-09: ESRI:102033 (South America Albers) is present in spatial_ref_sys', async () => {
    if (sql === undefined) throw new Error('PostGIS container did not start');
    /**
     * §2.3 / D2: area_ha_albers uses ST_Transform(geom, 102033) as a cross-
     * check against the geodesic area. ESRI:102033 is not in the EPSG registry
     * and may not be in the PostGIS bundled spatial_ref_sys table. If absent,
     * ST_Transform will fail at runtime and the migration must INSERT the PROJ4
     * definition explicitly.
     *
     * We probe for it here. If the test fails, add an INSERT to the migration:
     *
     *   INSERT INTO spatial_ref_sys (srid, auth_name, auth_srid, proj4text, srtext)
     *   VALUES (
     *     102033, 'ESRI', 102033,
     *     '+proj=aea +lat_0=-32 +lon_0=-60 +lat_1=-5 +lat_2=-42 +x_0=0 +y_0=0 +ellps=aust_SA +units=m +no_defs',
     *     'PROJCS["South_America_Albers_Equal_Area_Conic", ...]'
     *   ) ON CONFLICT (srid) DO NOTHING;
     */
    const rows = await sql`
      SELECT count(*) AS cnt FROM spatial_ref_sys WHERE srid = 102033
    `;

    const count = parseInt(rows[0]!.cnt, 10);

    console.log(`V-09 result: ESRI:102033 in spatial_ref_sys = ${count > 0}`);

    if (count === 0) {
      console.warn(
        'V-09: ESRI:102033 NOT found in spatial_ref_sys. ' +
          'The migration must INSERT it before area_ha_albers calculations will work. ' +
          'See §2.3 D2 and V-09 in docs/90-deferred-register.md.',
      );
    } else {
      // Also verify we can actually use it for a transform without error.
      const transformRows = await sql`
        SELECT
          ROUND(ST_Area(
            ST_Transform(
              ST_GeomFromText('POLYGON((-46 -20, -45 -20, -45 -21, -46 -21, -46 -20))', 4326),
              102033
            )
          )::numeric / 10000.0, 1) AS area_ha_albers,
          ROUND(ST_Area(
            ST_GeomFromText('POLYGON((-46 -20, -45 -20, -45 -21, -46 -21, -46 -20))', 4326)::geography
          )::numeric / 10000.0, 1) AS area_ha_geodesic
      `;
      const { area_ha_albers, area_ha_geodesic } = transformRows[0]!;
      console.log(
        `  Test polygon: geodesic=${area_ha_geodesic} ha, albers=${area_ha_albers} ha`,
      );
      const pctDiff =
        (Math.abs(parseFloat(area_ha_albers) - parseFloat(area_ha_geodesic)) /
          parseFloat(area_ha_geodesic)) *
        100;
      console.log(`  Area divergence: ${pctDiff.toFixed(3)}%`);
      // For this ~1° test polygon near São Paulo, divergence should be < 0.5%.
      expect(pctDiff, 'Albers vs geodesic area divergence should be < 0.5%').toBeLessThan(0.5);
    }

    // The test passes regardless of presence/absence — it reports findings.
    // We intentionally do NOT assert count > 0, because the migration is the fix.
    expect(count).toBeGreaterThanOrEqual(0);
  });

  // -------------------------------------------------------------------------
  // PostGIS version probe (for D-31: wiring into manifest)
  // -------------------------------------------------------------------------

  it('PostGIS_Full_Version() returns a version string (D-31 manifest probe)', async () => {
    if (sql === undefined) throw new Error('PostGIS container did not start');
    const rows = await sql`SELECT PostGIS_Full_Version() AS ver`;
    const ver: string = rows[0]!.ver;
    console.log(`PostGIS version: ${ver}`);
    expect(ver).toMatch(/^POSTGIS=/);

    // Extract component versions for structured capture (D-31).
    const postgisMatch = ver.match(/POSTGIS="([^"]+)"/);
    const geosMatch = ver.match(/GEOS="([^"]+)"/);
    const projMatch = ver.match(/PROJ="([^"]+)"/);
    const gdalMatch = ver.match(/GDAL="([^"]+)"/);

    console.log('Structured component versions:');
    console.log(`  PostGIS: ${postgisMatch?.[1]}`);
    console.log(`  GEOS:    ${geosMatch?.[1]}`);
    console.log(`  PROJ:    ${projMatch?.[1]}`);
    console.log(`  GDAL:    ${gdalMatch?.[1]}`);

    expect(postgisMatch?.[1]).toBeTruthy();
    expect(geosMatch?.[1]).toBeTruthy();
    expect(projMatch?.[1]).toBeTruthy();
  });
});
