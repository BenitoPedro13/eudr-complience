-- 0001_postgis_spatial.sql
--
-- PostGIS-specific DDL that Drizzle Kit cannot generate.
-- Applies after 0000_thin_ultimates.sql.
--
-- This migration:
--   1. Enables required PostgreSQL extensions
--   2. Inserts ESRI:102033 into spatial_ref_sys (V-09 fix)
--   3. Adds GiST spatial indices on all geometry columns
--   4. Adds the I3 exclusion constraint on plot_geometry valid time
--   5. Adds the I4 partial unique index on car_match (accepted status)
--   6. Adds I10 audit_event revoke (append-only)
--   7. Adds area_ha_geodesic as a GENERATED ALWAYS AS column on car_record
--   8. Adds check constraints that Drizzle's schema API cannot express
--   9. Adds row-level security (RLS) skeletons (D6, §9) — policies are in
--      a separate migration once the auth GUC strategy is finalised
--  10. Partitions risk_feature by list on dataset_version_id (D11 — see note)

-- ---------------------------------------------------------------------------
-- 1. Extensions (moved to 0000 — here for idempotency only)
-- ---------------------------------------------------------------------------

-- These are already created in 0000_thin_ultimates.sql. Repeated here as
-- IF NOT EXISTS guards so 0001 is safe to re-run in isolation.
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS citext;

-- ---------------------------------------------------------------------------
-- 2. ESRI:102033 — South America Albers Equal Area Conic (V-09)
--
-- This SRID is from the ESRI authority, not EPSG, and is NOT included in the
-- default PostGIS spatial_ref_sys table. Without it, ST_Transform(geom, 102033)
-- in area_ha_albers cross-checks will fail at runtime with "unknown SRID".
--
-- Parameters from EPSG/ESRI documentation:
--   Projection:        Albers Equal Area Conic
--   Datum:             South American 1969 (SAD69)
--   Central meridian:  -60°
--   Standard parallels: -5° and -42°
--   Latitude of origin: -32°
--   False easting/northing: 0, 0
--   Units: metres
--
-- This is the standard for national-level area calculations in Brazil. The
-- area_ha_albers cross-check in §2.3 and §2.4 uses this projection.
-- ---------------------------------------------------------------------------

INSERT INTO spatial_ref_sys (srid, auth_name, auth_srid, proj4text, srtext)
VALUES (
  102033,
  'ESRI',
  102033,
  '+proj=aea +lat_0=-32 +lon_0=-60 +lat_1=-5 +lat_2=-42 +x_0=0 +y_0=0 +datum=SAD69 +units=m +no_defs +type=crs',
  'PROJCS["South_America_Albers_Equal_Area_Conic",GEOGCS["GCS_South_American_1969",DATUM["D_South_American_1969",SPHEROID["GRS_1967_Truncated",6378160.0,298.25]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Albers"],PARAMETER["False_Easting",0.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",-60.0],PARAMETER["Standard_Parallel_1",-5.0],PARAMETER["Standard_Parallel_2",-42.0],PARAMETER["Latitude_Of_Origin",-32.0],UNIT["Meter",1.0]]'
) ON CONFLICT (srid) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3. GiST spatial indices
--
-- These CANNOT be expressed in Drizzle's index API for customType columns.
-- All spatial predicates run against the *_subdiv tables (§2.3), which have
-- the GiST indices. The parent geometry columns (plot_geometry.geom,
-- car_record.geom, risk_feature.geom) are NOT spatially indexed directly —
-- queries use the subdivided versions.
-- ---------------------------------------------------------------------------

-- plot_geometry_subdiv: the main join surface for analysis queries
CREATE INDEX plot_geometry_subdiv_gix
  ON plot_geometry_subdiv USING GIST (geom);

-- car_record_subdiv: used in the matching stage (§4 matching pipeline)
CREATE INDEX car_record_subdiv_gix
  ON car_record_subdiv USING GIST (geom);

-- risk_feature: partitioned table, index on parent propagates to partitions
-- in Postgres 12+. Once partitions are created, they inherit this index.
CREATE INDEX risk_feature_geom_gix
  ON risk_feature USING GIST (geom);

-- Supporting index: look up risk features by class within a dataset version
CREATE INDEX risk_feature_class_version_idx
  ON risk_feature (dataset_version_id, feature_class);

-- ---------------------------------------------------------------------------
-- 4. Exclusion constraint for I3
--
-- At most one active geometry version per plot per instant in valid time.
-- Expressed as an exclusion constraint using btree_gist over (plot_id, daterange).
-- Drizzle cannot express exclusion constraints.
--
-- The constraint:
--   EXCLUDE USING GIST (
--     plot_id WITH =,
--     daterange(valid_from, valid_to, '[)') WITH &&
--   ) WHERE (status = 'active')
-- ---------------------------------------------------------------------------

ALTER TABLE plot_geometry
  ADD CONSTRAINT i3_one_active_per_plot_per_instant
  EXCLUDE USING GIST (
    plot_id WITH =,
    daterange(valid_from, valid_to, '[)') WITH &&
  ) WHERE (status = 'active');

-- ---------------------------------------------------------------------------
-- 5. Partial unique index for I4
--
-- At most one accepted car_match per plot_geometry.
-- A partial unique index enforces this without blocking multiple pending/
-- rejected/ambiguous matches for the same geometry (the ranking use case).
-- ---------------------------------------------------------------------------

CREATE UNIQUE INDEX car_match_one_accepted
  ON car_match (plot_geometry_id)
  WHERE review_status = 'accepted';

-- ---------------------------------------------------------------------------
-- 6. audit_event — revoke UPDATE and DELETE (append-only, §2.3 I10)
--
-- Enforced at the DB level, not just the application level. A superuser can
-- still rewrite — see D-12 for the external timestamping question.
-- ---------------------------------------------------------------------------

REVOKE UPDATE, DELETE ON audit_event FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 7. area_ha_geodesic as GENERATED ALWAYS AS on car_record
--
-- Drizzle does not support GENERATED ALWAYS AS STORED columns in its schema
-- DSL for arbitrary expressions (it does for numeric increments). We alter
-- the column after creation.
--
-- Also do the same for plot_geometry.area_ha_geodesic (which references geom
-- that might be NULL — hence the CASE WHEN).
-- ---------------------------------------------------------------------------

-- car_record: geom is NOT NULL, so no CASE needed
ALTER TABLE car_record
  DROP COLUMN area_ha_geodesic;
ALTER TABLE car_record
  ADD COLUMN area_ha_geodesic numeric(14,4)
    GENERATED ALWAYS AS (ST_Area(geom::geography) / 10000.0) STORED;

-- plot_geometry: geom is nullable (point representation has NULL geom)
ALTER TABLE plot_geometry
  DROP COLUMN area_ha_geodesic;
ALTER TABLE plot_geometry
  ADD COLUMN area_ha_geodesic numeric(14,4)
    GENERATED ALWAYS AS (
      CASE WHEN geom IS NULL THEN NULL
           ELSE ST_Area(geom::geography) / 10000.0
      END
    ) STORED;

-- ---------------------------------------------------------------------------
-- 8. Check constraints Drizzle cannot express
--
-- These mirror the invariants and CHECK clauses from §2.3 DDL that the
-- Drizzle schema DSL cannot capture for custom types or multi-column logic.
-- ---------------------------------------------------------------------------

-- plot_geometry: exactly one of geom/point is non-null
ALTER TABLE plot_geometry
  ADD CONSTRAINT one_representation CHECK (
    (representation = 'polygon' AND geom IS NOT NULL AND point IS NULL)
    OR
    (representation = 'point'   AND point IS NOT NULL AND geom IS NULL)
  );

-- plot_geometry: valid_to must be after valid_from (if set)
ALTER TABLE plot_geometry
  ADD CONSTRAINT valid_period CHECK (
    valid_to IS NULL OR valid_to > valid_from
  );

-- lot_input: exactly one source (delivery or upstream lot)
ALTER TABLE lot_input
  ADD CONSTRAINT one_source CHECK (
    num_nonnulls(src_delivery_id, src_lot_id) = 1
  );

-- lot_input: no self-reference
ALTER TABLE lot_input
  ADD CONSTRAINT no_self CHECK (
    src_lot_id IS DISTINCT FROM lot_id
  );

-- delivery: quantity > 0
ALTER TABLE delivery
  ADD CONSTRAINT delivery_quantity_positive CHECK (quantity_kg > 0);

-- lot: quantity > 0
ALTER TABLE lot
  ADD CONSTRAINT lot_quantity_positive CHECK (quantity_kg > 0);

-- lot_input: quantity > 0
ALTER TABLE lot_input
  ADD CONSTRAINT lot_input_quantity_positive CHECK (quantity_kg > 0);

-- shipment_line: quantity > 0
ALTER TABLE shipment_line
  ADD CONSTRAINT shipment_line_quantity_positive CHECK (quantity_kg > 0);

-- car_match: scores in [0,1]
ALTER TABLE car_match
  ADD CONSTRAINT car_match_scores_valid CHECK (
    iou BETWEEN 0 AND 1
    AND containment_plot_in_car BETWEEN 0 AND 1
    AND containment_car_in_plot BETWEEN 0 AND 1
    AND confidence BETWEEN 0 AND 1
  );

-- dataset_version: exactly one current per source (partial unique index)
CREATE UNIQUE INDEX dataset_version_one_current
  ON dataset_version (source_key)
  WHERE is_current;

-- ---------------------------------------------------------------------------
-- 9. Row-level security (RLS) skeletons (D6, §9)
--
-- Enable RLS on all tenant-scoped tables. Policies are not defined here
-- because the auth GUC strategy (set_config('app.current_org', ...) vs.
-- connection-per-org vs. JWT claim extraction) is not yet decided (C-02).
-- 
-- The tables have RLS ENABLED but no policy = access denied for non-superusers.
-- This is intentional: it forces us to define policies before any API endpoint
-- works against a real DB, rather than discovering the gap in production.
--
-- When ready, add policies in migration 0002_rls_policies.sql.
-- ---------------------------------------------------------------------------

ALTER TABLE organization        ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_user            ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership          ENABLE ROW LEVEL SECURITY;
ALTER TABLE producer            ENABLE ROW LEVEL SECURITY;
ALTER TABLE property            ENABLE ROW LEVEL SECURITY;
ALTER TABLE plot                ENABLE ROW LEVEL SECURITY;
ALTER TABLE plot_geometry       ENABLE ROW LEVEL SECURITY;
ALTER TABLE plot_geometry_subdiv ENABLE ROW LEVEL SECURITY;
ALTER TABLE car_match           ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery            ENABLE ROW LEVEL SECURITY;
ALTER TABLE lot                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE lot_input           ENABLE ROW LEVEL SECURITY;
ALTER TABLE shipment            ENABLE ROW LEVEL SECURITY;
ALTER TABLE shipment_line       ENABLE ROW LEVEL SECURITY;
ALTER TABLE analysis_run        ENABLE ROW LEVEL SECURITY;
ALTER TABLE analysis_result     ENABLE ROW LEVEL SECURITY;
ALTER TABLE finding             ENABLE ROW LEVEL SECURITY;
ALTER TABLE dossier             ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_event         ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence            ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence_link       ENABLE ROW LEVEL SECURITY;

-- Shared reference tables: no RLS (readable by all orgs; written only by jobs)
-- data_source, dataset_version, car_record, car_record_subdiv, risk_feature

-- ---------------------------------------------------------------------------
-- 10. risk_feature partitioning note (D11)
--
-- The risk_feature table is defined as a regular table above (Drizzle generated
-- it without PARTITION BY because Drizzle does not support partitioned tables).
-- When the first dataset version is ingested, convert to partitioned:
--
--   BEGIN;
--   ALTER TABLE risk_feature RENAME TO risk_feature_old;
--   CREATE TABLE risk_feature (LIKE risk_feature_old INCLUDING ALL)
--     PARTITION BY LIST (dataset_version_id);
--   INSERT INTO risk_feature SELECT * FROM risk_feature_old;
--   DROP TABLE risk_feature_old;
--   COMMIT;
--
-- Or, if D11's benchmark shows the unpartitioned approach is fine at scale,
-- keep it unpartitioned and remove this comment in a future migration.
-- ---------------------------------------------------------------------------
