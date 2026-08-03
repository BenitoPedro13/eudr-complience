# 2. Domain model and data dictionary

## 2.1 Six modelling decisions, and why

Everything below follows from these. If you disagree with one, say so now — reversing any of them after section 4 is written costs the whole downstream spec.

### D1. Canonical storage CRS is EPSG:4326, and every geometry column declares it

CAR data arrives in **SIRGAS 2000 (EPSG:4674)**. GPS gives **WGS 84 (EPSG:4326)**. Every global raster layer (Hansen, JRC) and every web map is 4326/3857.

SIRGAS 2000 is realised on ITRF2000 at epoch 2000.4; WGS 84 tracks ITRF closely. The South American plate moves roughly 1–2 cm/year, so by 2026 the accumulated divergence is on the order of **0.3–0.5 m** — larger than you'd like, far smaller than the GPS accuracy of a phone under canopy (3–10 m) and far smaller than the typical CAR polygon error (tens to hundreds of metres). [VERIFY: the exact PROJ transformation pipeline used for EPSG:4674 → EPSG:4326 in your PostGIS/PROJ version. Run `SELECT ST_AsText(ST_Transform(ST_GeomFromText('POINT(-45 -21)',4674),4326));` and confirm whether PROJ applies a real shift or a null transform. If it is a null transform, document that as a known, bounded, sub-metre error rather than pretending it is exact.]

**Decision:** store canonical geometry in 4326. Always record `source_crs` on ingest. Never discard the raw source geometry.

### D2. Area is computed geodesically, not in a projected CRS

The brief worried about Brazil spanning UTM 18S–25S and fazendas straddling zones. That worry dissolves: `ST_Area(geom::geography)` computes on the WGS 84 spheroid with no zone at all, accurate to well under 0.1% for polygons of this size, and it is deterministic.

**Decision:** `area_ha_geodesic` from `ST_Area(geom::geography) / 10000` is the canonical area, stored as a generated column. A secondary `area_ha_albers` from `ST_Transform(geom, 102033)` (South America Albers Equal Area Conic) is stored as a cross-check; a divergence >0.5% is a data-quality flag, not an error. [VERIFY: 102033 is an ESRI code, not EPSG — confirm it is present in your PostGIS `spatial_ref_sys`, and insert it explicitly in a migration if not. Do not assume.]

The declared CAR area will disagree with both. That disagreement is *information* (`area_discrepancy_pct` on the match record), not a bug to be suppressed.

### D3. Geometry type is always `MultiPolygon`

`ST_MakeValid` can return a `Polygon`, `MultiPolygon`, or `GeometryCollection` depending on input. Storing a union type means every downstream query has to defend itself.

**Decision:** the column is `geometry(MultiPolygon, 4326)`, enforced. The repair step is responsible for coercing, and for **recording what it had to do** — if `ST_MakeValid` returned a `GeometryCollection`, the repair log records that, records the discarded component types and their areas, and if any discarded component exceeds a threshold the geometry is rejected to review rather than silently accepted. The area change from repair is stored, not thrown away. Detail in section 4.

### D4. Geometry is versioned bitemporally, and analyses pin a version — not an entity

The brief is right that a 2029 auditor must reproduce a 2026 result. That requires two independent time axes:

- **Valid time** — when this geometry was the true shape of the plot on the ground (`valid_from` / `valid_to`).
- **Transaction time** — when we recorded it (`recorded_at`), which never changes and is never deleted.

`plot_geometry` rows are **immutable**. A correction creates a new version and closes the old one. An `analysis_result` references `plot_geometry_id`, never `plot_id`. A dossier references `analysis_run_id`. That chain is what makes 2029 possible.

### D5. Evidence is content-addressed

Every external artefact — a downloaded shapefile, a SICAR screenshot, a satellite chip, a rendered PDF — is stored by `sha256` of its bytes at `s3://<bucket>/evidence/<sha256[0:2]>/<sha256>`. The database stores the hash, the media type, the retrieval provenance, and nothing about the path. Deduplication is free, tamper-evidence is free, and "did this file change" is a string comparison.

### D6. Tenant isolation is enforced in the database, not the application

Every tenant-scoped table carries `org_id uuid NOT NULL` and has Postgres **row-level security** enabled against a session GUC. A forgotten `WHERE org_id = ?` in application code then returns zero rows instead of another cooperative's members. For a solo developer, moving this invariant below the application is worth the friction. Detail in section 9.

---

## 2.2 Entity relationship diagram

```mermaid
erDiagram
    ORGANIZATION ||--o{ MEMBERSHIP : has
    ORGANIZATION ||--o{ PRODUCER : registers
    ORGANIZATION ||--o{ PROPERTY : manages
    ORGANIZATION ||--o{ LOT : produces
    ORGANIZATION ||--o{ SHIPMENT : ships
    APP_USER ||--o{ MEMBERSHIP : holds

    PRODUCER ||--o{ PROPERTY : owns
    PROPERTY ||--o{ PLOT : contains
    PROPERTY ||--o{ CAR_MATCH : "reconciles to"
    CAR_RECORD ||--o{ CAR_MATCH : "candidate for"

    PLOT ||--o{ PLOT_GEOMETRY : "versioned as"
    PLOT_GEOMETRY ||--o{ PLOT_GEOMETRY_SUBDIV : "indexed by"
    PLOT_GEOMETRY ||--o{ ANALYSIS_RESULT : "analysed in"

    ANALYSIS_RUN ||--o{ ANALYSIS_RESULT : contains
    ANALYSIS_RUN }o--o{ DATASET_VERSION : pins
    ANALYSIS_RESULT ||--o{ FINDING : yields
    FINDING }o--|| DATASET_VERSION : "sourced from"
    FINDING ||--o{ EVIDENCE_LINK : "supported by"

    PRODUCER ||--o{ DELIVERY : delivers
    PLOT ||--o{ DELIVERY : "harvested from"
    DELIVERY ||--o{ LOT_INPUT : "feeds"
    LOT ||--o{ LOT_INPUT : "composed of"
    LOT ||--o{ LOT_INPUT : "cascades into"
    LOT ||--o{ SHIPMENT_LINE : "allocated to"
    SHIPMENT ||--o{ SHIPMENT_LINE : contains

    SHIPMENT ||--o{ DOSSIER : "evidenced by"
    DOSSIER }o--|| ANALYSIS_RUN : pins
    DOSSIER ||--o{ EVIDENCE_LINK : bundles
    EVIDENCE ||--o{ EVIDENCE_LINK : referenced

    ORGANIZATION ||--o{ AUDIT_EVENT : records
```

`CAR_RECORD` and `DATASET_VERSION` are deliberately **outside** the tenancy boundary — they are shared reference data, read by all orgs, written only by ingestion jobs.

---

## 2.3 Core DDL

Postgres 16 + PostGIS 3.4. Extensions: `postgis`, `pgcrypto`, `btree_gist`.

### Tenancy and identity

```sql
CREATE TABLE organization (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_name     text NOT NULL,
  trade_name     text,
  cnpj           char(14) UNIQUE,          -- digits only, no mask, no check digits stored
  org_type       text NOT NULL
                 CHECK (org_type IN ('cooperativa','exportador','trader','importador_ue','outro')),
  country        char(2) NOT NULL DEFAULT 'BR',
  locale         text NOT NULL DEFAULT 'pt-BR',
  created_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz
);

CREATE TABLE app_user (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email          citext NOT NULL UNIQUE,
  full_name      text NOT NULL,
  locale         text NOT NULL DEFAULT 'pt-BR',
  created_at     timestamptz NOT NULL DEFAULT now(),
  disabled_at    timestamptz
);

CREATE TABLE membership (
  org_id         uuid NOT NULL REFERENCES organization(id),
  user_id        uuid NOT NULL REFERENCES app_user(id),
  role           text NOT NULL
                 CHECK (role IN ('owner','compliance_officer','field_agent','viewer')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, user_id)
);
```

### Producers and properties

```sql
CREATE TABLE producer (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id           uuid NOT NULL REFERENCES organization(id),
  external_ref     text,                    -- the coop's own member number
  full_name        text NOT NULL,
  doc_type         text CHECK (doc_type IN ('CPF','CNPJ')),
  doc_number       text,                    -- digits only; PII, see §9
  doc_number_hash  bytea,                   -- sha256(doc_number) for lista-suja matching without exposure
  created_at       timestamptz NOT NULL DEFAULT now(),
  deleted_at       timestamptz,
  UNIQUE (org_id, external_ref)
);

CREATE TABLE property (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id             uuid NOT NULL REFERENCES organization(id),
  producer_id        uuid REFERENCES producer(id),
  name               text NOT NULL,
  car_code           text,                  -- as declared by the user; NOT trusted, NOT a FK
  municipio_ibge     char(7),
  uf                 char(2),
  created_at         timestamptz NOT NULL DEFAULT now(),
  deleted_at         timestamptz
);
CREATE INDEX ON property (org_id, car_code);
```

`car_code` is text on `property` and there is **no foreign key to `car_record`**. That is the whole point of section 4's matching stage: the relationship is probabilistic and lives in `car_match`.

### Plots and versioned geometry

```sql
CREATE TABLE plot (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id         uuid NOT NULL REFERENCES organization(id),
  property_id    uuid NOT NULL REFERENCES property(id),
  name           text NOT NULL,             -- "Talhão 3", "Café Alto"
  commodity      text NOT NULL
                 CHECK (commodity IN ('coffee','cocoa','soy','cattle','palm','rubber','wood')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz
);

CREATE TYPE geometry_source AS ENUM (
  'car_import','user_upload','field_polygon','field_point','manual_draw','derived'
);

CREATE TABLE plot_geometry (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                uuid NOT NULL REFERENCES organization(id),
  plot_id               uuid NOT NULL REFERENCES plot(id),
  version               integer NOT NULL,

  -- Representation. Exactly one of geom / point is non-null.
  geom                  geometry(MultiPolygon, 4326),
  point                 geometry(Point, 4326),
  representation        text NOT NULL CHECK (representation IN ('polygon','point')),

  -- Provenance
  source                geometry_source NOT NULL,
  source_crs            integer NOT NULL,            -- EPSG of the original
  source_file_evidence_id uuid REFERENCES evidence(id),
  captured_at           timestamptz,                 -- when measured in the field / published by source
  captured_by_user_id   uuid REFERENCES app_user(id),

  -- Raw + repair audit trail
  raw_geom              geometry(Geometry, 4326),    -- pre-repair, ANY type, never queried spatially
  repair_log            jsonb NOT NULL DEFAULT '[]'::jsonb,
  simplify_tolerance_m  numeric(6,2),
  vertex_count          integer NOT NULL,
  was_repaired          boolean NOT NULL DEFAULT false,
  repair_area_delta_pct numeric(8,4),

  -- Measurements
  area_ha_geodesic      numeric(14,4)
                        GENERATED ALWAYS AS
                        (CASE WHEN geom IS NULL THEN NULL
                              ELSE ST_Area(geom::geography)/10000.0 END) STORED,
  area_ha_albers        numeric(14,4),
  gps_accuracy_p50_m    numeric(6,2),
  gps_accuracy_p95_m    numeric(6,2),

  -- Bitemporal
  valid_from            date NOT NULL,
  valid_to              date,                        -- NULL = current
  recorded_at           timestamptz NOT NULL DEFAULT now(),
  superseded_by         uuid REFERENCES plot_geometry(id),

  status                text NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active','superseded','rejected')),

  UNIQUE (plot_id, version),
  CONSTRAINT one_representation CHECK (
    (representation = 'polygon' AND geom IS NOT NULL AND point IS NULL) OR
    (representation = 'point'   AND point IS NOT NULL AND geom IS NULL)
  ),
  CONSTRAINT valid_period CHECK (valid_to IS NULL OR valid_to > valid_from)
);
```

> **Point vs polygon is a first-class distinction, not a degenerate case.** Per Challenge 2 in section 1, sub-4 ha plots are legitimately represented by a point. Spatial overlay against a point is a different operation (buffer or point-in-polygon) with different semantics, and pretending a point is a tiny polygon would produce silently wrong risk results.

**No spatial index on `plot_geometry.geom` directly.** A GiST index over 50,000-vertex fazenda polygons is close to useless because the bounding box covers half a município. Instead:

```sql
CREATE TABLE plot_geometry_subdiv (
  geometry_id  uuid NOT NULL REFERENCES plot_geometry(id) ON DELETE CASCADE,
  part_no      integer NOT NULL,
  geom         geometry(Polygon, 4326) NOT NULL,
  PRIMARY KEY (geometry_id, part_no)
);
CREATE INDEX plot_geometry_subdiv_gix ON plot_geometry_subdiv USING GIST (geom);

-- Populated by:  INSERT ... SELECT id, row_number() OVER (), ST_Subdivide(geom, 512)
--                FROM plot_geometry WHERE id = $1;
```

512 vertices per part is the working default. [VERIFY: benchmark 256 / 512 / 1024 against your actual CAR data before fixing this. The optimum depends on polygon complexity distribution, and Brazilian fazenda boundaries are unusually complex where they follow watercourses.]

All spatial predicates run against `plot_geometry_subdiv` and are then aggregated back per `geometry_id`. Intersection areas must be summed over parts and de-duplicated where a feature straddles two parts — section 4 specifies the aggregation.

### CAR reference data and reconciliation

```sql
-- Shared reference data. NOT tenant-scoped.
CREATE TABLE car_record (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  car_code           text NOT NULL,
  uf                 char(2) NOT NULL,
  municipio_ibge     char(7),
  status             text,          -- AT / PE / SU / CA  [VERIFY the real SICAR status domain]
  condition          text,
  declared_area_ha   numeric(14,4),
  geom               geometry(MultiPolygon, 4326) NOT NULL,
  area_ha_geodesic   numeric(14,4)
                     GENERATED ALWAYS AS (ST_Area(geom::geography)/10000.0) STORED,
  dataset_version_id uuid NOT NULL REFERENCES dataset_version(id),
  ingested_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (car_code, dataset_version_id)
);

CREATE TABLE car_record_subdiv (
  car_record_id uuid NOT NULL REFERENCES car_record(id) ON DELETE CASCADE,
  part_no       integer NOT NULL,
  geom          geometry(Polygon, 4326) NOT NULL,
  PRIMARY KEY (car_record_id, part_no)
);
CREATE INDEX car_record_subdiv_gix ON car_record_subdiv USING GIST (geom);
```

The `UNIQUE (car_code, dataset_version_id)` is deliberate: the same CAR code appears in multiple snapshots with **different geometry**, because registrations get retificado. Both versions are kept. A dossier from March 2026 references the March snapshot forever.

```sql
CREATE TYPE match_relation AS ENUM (
  'same_property',       -- our polygon and the CAR polygon describe the same parcel
  'plot_within_car',     -- our plot sits inside the CAR property
  'car_within_plot',     -- rare; our geometry covers several CAR records
  'partial_overlap',     -- neither contains the other
  'no_relation'
);

CREATE TABLE car_match (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                uuid NOT NULL REFERENCES organization(id),
  plot_geometry_id      uuid NOT NULL REFERENCES plot_geometry(id),
  car_record_id         uuid NOT NULL REFERENCES car_record(id),

  -- Scores. All computed, all stored, none collapsed into a single number in the DB.
  iou                   numeric(6,5) NOT NULL,   -- intersection over union
  containment_plot_in_car numeric(6,5) NOT NULL, -- A∩B / A
  containment_car_in_plot numeric(6,5) NOT NULL, -- A∩B / B
  hausdorff_m           numeric(10,2),
  centroid_offset_m     numeric(10,2),
  area_ratio            numeric(10,5),
  area_discrepancy_pct  numeric(8,4),            -- vs car_record.declared_area_ha

  inferred_relation     match_relation NOT NULL,
  confidence            numeric(5,4) NOT NULL,   -- 0..1, from the scoring model in §4
  rank                  integer NOT NULL,        -- 1 = best candidate for this geometry

  review_status         text NOT NULL DEFAULT 'pending'
                        CHECK (review_status IN ('pending','accepted','rejected','ambiguous')),
  reviewed_by_user_id   uuid REFERENCES app_user(id),
  reviewed_at           timestamptz,
  review_note           text,

  scorer_version        text NOT NULL,           -- so rescoring is detectable
  created_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plot_geometry_id, car_record_id, scorer_version)
);

-- At most one accepted match per geometry.
CREATE UNIQUE INDEX car_match_one_accepted
  ON car_match (plot_geometry_id)
  WHERE review_status = 'accepted';
```

That partial unique index is the structural expression of the brief's key insight: **the system produces a ranked candidate set, and only a human collapses it to a match.**

### Dataset versioning — the reproducibility spine

```sql
CREATE TABLE data_source (
  key            text PRIMARY KEY,      -- 'prodes_amazonia','mapbiomas_col10','ibama_embargos',...
  display_name   text NOT NULL,
  authority      text NOT NULL,         -- 'INPE','MapBiomas','IBAMA','FUNAI','ICMBio','UMD'
  licence        text NOT NULL,
  licence_url    text,
  commercial_use_ok boolean,            -- NULL = unresolved; blocks release. See §5.
  spatial_res_m  numeric(8,2),
  mmu_ha         numeric(8,3),          -- minimum mapping unit; critical for smallholders
  notes          text
);

CREATE TABLE dataset_version (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key      text NOT NULL REFERENCES data_source(key),
  version_label   text NOT NULL,        -- 'PRODES 2025 consolidado', 'Collection 10'
  temporal_from   date,
  temporal_to     date,
  retrieved_at    timestamptz NOT NULL,
  source_uri      text NOT NULL,
  content_sha256  bytea,                -- of the downloaded artefact, where feasible
  storage_uri     text,                 -- our archived copy
  feature_count   bigint,
  is_current      boolean NOT NULL DEFAULT false,
  UNIQUE (source_key, version_label)
);
CREATE UNIQUE INDEX ON dataset_version (source_key) WHERE is_current;
```

Every risk layer's features live in one partitioned table keyed by `dataset_version_id`, rather than a table per source:

```sql
CREATE TABLE risk_feature (
  id                 bigserial,
  dataset_version_id uuid NOT NULL REFERENCES dataset_version(id),
  feature_class      text NOT NULL,   -- 'deforestation','embargo','indigenous_land','conservation_unit'
  event_date         date,            -- clearing date / embargo date, where the source provides it
  event_year         smallint,
  attrs              jsonb NOT NULL DEFAULT '{}'::jsonb,
  geom               geometry(MultiPolygon, 4326) NOT NULL,
  PRIMARY KEY (id, dataset_version_id)
) PARTITION BY LIST (dataset_version_id);
```

[VERIFY: partitioning by `dataset_version_id` requires creating a partition per ingested version, which is operationally noisy for a solo dev. Benchmark the simpler alternative — one unpartitioned table with a composite GiST index `(dataset_version_id, geom)` — before committing. Partition only if query plans demand it.]

### Chain of custody

```sql
CREATE TABLE delivery (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id         uuid NOT NULL REFERENCES organization(id),
  producer_id    uuid NOT NULL REFERENCES producer(id),
  plot_id        uuid REFERENCES plot(id),      -- NULL = producer-level, plot unknown
  commodity      text NOT NULL,
  harvest_year   smallint NOT NULL,
  delivered_at   date NOT NULL,
  quantity_kg    numeric(14,3) NOT NULL CHECK (quantity_kg > 0),
  quality_grade  text,
  doc_type       text,                          -- 'nota_fiscal','romaneio','recibo'
  doc_ref        text,
  doc_evidence_id uuid REFERENCES evidence(id),
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE lot (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id            uuid NOT NULL REFERENCES organization(id),
  code              text NOT NULL,
  commodity         text NOT NULL,
  product_form      text NOT NULL,   -- 'cereja','coco','beneficiado','verde','amendoa','nibs'
  quantity_kg       numeric(14,3) NOT NULL CHECK (quantity_kg > 0),
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, code)
);

-- A lot is composed of deliveries and/or other lots: a DAG, not a tree.
CREATE TABLE lot_input (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id            uuid NOT NULL REFERENCES organization(id),
  lot_id            uuid NOT NULL REFERENCES lot(id),
  src_delivery_id   uuid REFERENCES delivery(id),
  src_lot_id        uuid REFERENCES lot(id),
  quantity_kg       numeric(14,3) NOT NULL CHECK (quantity_kg > 0),
  yield_factor      numeric(8,6) NOT NULL DEFAULT 1.0,  -- input_kg * yield = output_kg
  CONSTRAINT one_source CHECK (num_nonnulls(src_delivery_id, src_lot_id) = 1),
  CONSTRAINT no_self CHECK (src_lot_id IS DISTINCT FROM lot_id)
);

CREATE TABLE shipment (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id             uuid NOT NULL REFERENCES organization(id),
  reference          text NOT NULL,
  buyer_name         text NOT NULL,
  buyer_country      char(2) NOT NULL,
  buyer_eori         text,                 -- EU operator identifier, if known
  hs_code            text NOT NULL,        -- e.g. '0901.11'
  container_ref      text,
  invoice_ref        text,
  shipped_at         date,
  status             text NOT NULL DEFAULT 'draft'
                     CHECK (status IN ('draft','ready','shipped','cancelled')),
  UNIQUE (org_id, reference)
);

CREATE TABLE shipment_line (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       uuid NOT NULL REFERENCES organization(id),
  shipment_id  uuid NOT NULL REFERENCES shipment(id),
  lot_id       uuid NOT NULL REFERENCES lot(id),
  quantity_kg  numeric(14,3) NOT NULL CHECK (quantity_kg > 0)
);
```

**Volume conservation is an invariant, and it is not expressible as a table constraint.** It must be enforced by a validation function invoked on every mutation and re-checked at dossier generation:

```
for each lot L:
    Σ(lot_input.quantity_kg × yield_factor) ≥ L.quantity_kg            (no creation of mass)
for each delivery D:
    Σ(lot_input.quantity_kg where src_delivery_id = D) ≤ D.quantity_kg (no double-spending)
for each lot L:
    Σ(shipment_line.quantity_kg) + Σ(downstream lot_input) ≤ L.quantity_kg
for each lot L consumed downstream or shipped:
    at least one lot_input row exists                                (no untraceable allocation)
graph(lot_input) is acyclic
```

Yield factors matter and are commodity-specific — for coffee, café cereja → café beneficiado is roughly 0.5 by mass [VERIFY with Embrapa Café; it varies by processing method (natural / despolpado / lavado) and by moisture, and getting it wrong makes mass balance fail in a way users will read as a bug in your software]. Store the factor per `lot_input` rather than as a global constant so the user can correct it.

### Analysis, findings, evidence, dossier

```sql
CREATE TABLE analysis_run (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id             uuid NOT NULL REFERENCES organization(id),
  scope              text NOT NULL CHECK (scope IN ('plot','property','portfolio','shipment')),
  scope_ref_id       uuid,
  code_version_sha   text NOT NULL,        -- git SHA of the analysis code
  ruleset_version    text NOT NULL,        -- version of the thresholds/decision rules
  config             jsonb NOT NULL,       -- every threshold, materialised, not referenced
  started_at         timestamptz NOT NULL DEFAULT now(),
  finished_at        timestamptz,
  status             text NOT NULL DEFAULT 'running'
                     CHECK (status IN ('running','succeeded','failed','partial'))
);

-- Explicit pin table: which dataset versions this run consulted.
CREATE TABLE analysis_run_dataset (
  analysis_run_id    uuid NOT NULL REFERENCES analysis_run(id),
  dataset_version_id uuid NOT NULL REFERENCES dataset_version(id),
  PRIMARY KEY (analysis_run_id, dataset_version_id)
);

CREATE TABLE analysis_result (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id             uuid NOT NULL REFERENCES organization(id),
  analysis_run_id    uuid NOT NULL REFERENCES analysis_run(id),
  plot_geometry_id   uuid NOT NULL REFERENCES plot_geometry(id),   -- NOT plot_id. Deliberate.
  verdict            text NOT NULL
                     CHECK (verdict IN ('compliant','needs_review','non_compliant','insufficient_data')),
  verdict_reason     text NOT NULL,
  computed_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (analysis_run_id, plot_geometry_id)
);

CREATE TABLE finding (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id             uuid NOT NULL REFERENCES organization(id),
  analysis_result_id uuid NOT NULL REFERENCES analysis_result(id),
  dataset_version_id uuid NOT NULL REFERENCES dataset_version(id),
  finding_type       text NOT NULL,        -- 'deforestation_post_2020','embargo_overlap',
                                           -- 'indigenous_land_overlap','conservation_unit_overlap',
                                           -- 'no_car_match','ambiguous_car_match','lista_suja',
                                           -- 'area_discrepancy','geometry_repaired'
  severity           text NOT NULL CHECK (severity IN ('info','warning','blocking')),
  overlap_area_ha    numeric(14,4),
  overlap_pct        numeric(7,4),
  event_date_min     date,
  event_date_max     date,
  detail             jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE evidence (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sha256         bytea NOT NULL UNIQUE,
  byte_size      bigint NOT NULL,
  media_type     text NOT NULL,
  storage_uri    text NOT NULL,
  origin_uri     text,
  retrieved_at   timestamptz NOT NULL,
  retrieved_by   text NOT NULL,      -- 'ingest:prodes', 'render:dossier', 'upload:user:<uuid>'
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE evidence_link (
  evidence_id  uuid NOT NULL REFERENCES evidence(id),
  subject_type text NOT NULL,        -- 'finding','dossier','plot_geometry','delivery'
  subject_id   uuid NOT NULL,
  role         text NOT NULL,        -- 'source_file','satellite_chip','screenshot','rendered_pdf'
  PRIMARY KEY (evidence_id, subject_type, subject_id, role)
);

CREATE TABLE dossier (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id              uuid NOT NULL REFERENCES organization(id),
  shipment_id         uuid NOT NULL REFERENCES shipment(id),
  analysis_run_id     uuid NOT NULL REFERENCES analysis_run(id),
  manifest            jsonb NOT NULL,     -- full machine-readable bundle
  content_sha256      bytea NOT NULL,     -- hash of canonicalised manifest
  pdf_evidence_id     uuid REFERENCES evidence(id),
  share_token         text UNIQUE,        -- for the EU buyer link
  share_expires_at    timestamptz,
  generated_at        timestamptz NOT NULL DEFAULT now(),
  generated_by_user_id uuid REFERENCES app_user(id),
  superseded_by       uuid REFERENCES dossier(id)
);
```

Dossiers are **immutable**. A regenerated dossier is a new row with `superseded_by` set on the old one. The share link continues to resolve to the version the buyer originally saw, with a banner indicating a newer version exists.

### Audit log

```sql
CREATE TABLE audit_event (
  seq          bigserial PRIMARY KEY,
  org_id       uuid REFERENCES organization(id),
  actor_type   text NOT NULL CHECK (actor_type IN ('user','system','job')),
  actor_id     text NOT NULL,
  action       text NOT NULL,          -- 'car_match.accept', 'dossier.generate', ...
  subject_type text NOT NULL,
  subject_id   uuid,
  payload      jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at  timestamptz NOT NULL DEFAULT now(),
  prev_hash    bytea,
  hash         bytea NOT NULL          -- sha256(prev_hash || canonical_json(row))
);
REVOKE UPDATE, DELETE ON audit_event FROM PUBLIC;
```

Hash chaining gives tamper-evidence without external infrastructure. It does not give tamper-*proofing* — a DB superuser can rewrite the whole chain. If a customer needs stronger, publish the daily head hash somewhere external. Do not build blockchain; publish a hash to a timestamping service. [VERIFY: whether any prospective customer or their auditor actually asks for this. My expectation is no, and that this is over-engineering until someone asks.]

---

## 2.4 Data dictionary — selected fields with real ambiguity

Full field lists are in the DDL above. This table covers only the fields where type, unit, or CRS carries a decision that could be got wrong.

| Entity.field | Type | Unit / CRS | Null? | Notes |
|---|---|---|---|---|
| `plot_geometry.geom` | `geometry(MultiPolygon,4326)` | degrees, WGS 84 | Yes (if point) | Always MultiPolygon. Never queried spatially — use `plot_geometry_subdiv`. |
| `plot_geometry.point` | `geometry(Point,4326)` | degrees, WGS 84 | Yes (if polygon) | Stored to 6 decimal places on export, per Art. 9. [VERIFY the required precision.] |
| `plot_geometry.raw_geom` | `geometry(Geometry,4326)` | degrees | Yes | Any type incl. invalid. Never indexed, never queried with predicates. Legal audit trail only. |
| `plot_geometry.source_crs` | `integer` | EPSG code | No | 4674 for CAR, 4326 for GPS. Recorded even when the transform is a no-op. |
| `plot_geometry.area_ha_geodesic` | `numeric(14,4)` | hectares | Yes | Generated. Spheroidal via `geography`. **This is the canonical area.** |
| `plot_geometry.area_ha_albers` | `numeric(14,4)` | hectares | Yes | Cross-check only. Divergence >0.5% ⇒ data-quality finding. |
| `plot_geometry.simplify_tolerance_m` | `numeric(6,2)` | metres | Yes | **A legal parameter, not a performance knob.** Non-null means the boundary was moved. Must appear in the dossier. |
| `plot_geometry.gps_accuracy_p50_m` | `numeric(6,2)` | metres | Yes | From the device. Populated only for `field_*` sources. |
| `plot_geometry.valid_from` / `valid_to` | `date` | — | `valid_to` yes | Valid time. `valid_to IS NULL` = current. |
| `plot_geometry.recorded_at` | `timestamptz` | UTC | No | Transaction time. Immutable. |
| `car_match.iou` | `numeric(6,5)` | ratio 0–1 | No | Intersection ÷ union of areas, computed geodesically. |
| `car_match.containment_plot_in_car` | `numeric(6,5)` | ratio 0–1 | No | ≈1.0 with low IoU ⇒ `plot_within_car`, which is normal and not a poor match. |
| `car_match.hausdorff_m` | `numeric(10,2)` | metres | Yes | `ST_HausdorffDistance` on a metric projection, not on 4326 degrees. |
| `car_match.confidence` | `numeric(5,4)` | 0–1 | No | Model output, not a probability. UI must never present it as "% chance of being correct". |
| `risk_feature.event_date` | `date` | — | Yes | Clearing date. Null for sources giving only a year. The 2020-12-31 cut-off comparison must handle both. |
| `data_source.mmu_ha` | `numeric(8,3)` | hectares | Yes | Minimum mapping unit. Drives the "this source cannot see clearings smaller than X on your 3 ha plot" caveat that **must** appear in the dossier. |
| `delivery.quantity_kg` | `numeric(14,3)` | kilograms | No | Always kg. Never sacas, never arrobas — convert at the UI boundary and store the original in `attrs`. |
| `lot_input.yield_factor` | `numeric(8,6)` | dimensionless | No | `output_kg = input_kg × yield_factor`. Per-edge, user-correctable. |
| `producer.doc_number` | `text` | digits only | Yes | CPF is personal data under LGPD. Encryption and retention in §9. |
| `producer.doc_number_hash` | `bytea` | sha256 | Yes | Enables *lista suja* matching without decrypting. CPF has low entropy — a rainbow table over all valid CPFs is trivial, so this is **not** a privacy control, only an operational convenience. Do not claim otherwise. |
| `dossier.content_sha256` | `bytea` | sha256 | No | Over canonicalised JSON (RFC 8785 JCS). The canonicalisation rule must be pinned and versioned, or verification breaks silently. |

---

## 2.5 Invariants

Stated once, tested in section 8, referenced from section 4.

| # | Invariant | Enforced by |
|---|---|---|
| I1 | Every tenant-scoped row's `org_id` matches the session org | RLS policy |
| I2 | `plot_geometry` rows are never updated after `recorded_at`, except `valid_to` / `superseded_by` / `status` | Trigger |
| I3 | At most one `active` geometry version per plot per instant in valid time | Exclusion constraint on `(plot_id, daterange(valid_from, valid_to))` using `btree_gist` |
| I4 | At most one `accepted` `car_match` per `plot_geometry` | Partial unique index |
| I5 | `lot_input` graph is acyclic | Recursive CTE check on insert |
| I6 | Volume conservation at every lot and delivery | Validation function; re-verified at dossier generation |
| I7 | Every `finding` names the `dataset_version` it came from | `NOT NULL` FK |
| I8 | Every `analysis_result` references a `plot_geometry`, never a `plot` | Schema |
| I9 | Every `dossier` pins exactly one `analysis_run` | `NOT NULL` FK |
| I10 | `audit_event.hash` chain is unbroken | Nightly verification job |
| I11 | A dossier cannot be generated from an `analysis_run` whose datasets include one with `commercial_use_ok IS NOT TRUE` | Pre-generation check. Protects you from §5's licensing landmines. |

I11 is unusual and I want to flag it deliberately: it puts a **licence check in the hot path of your revenue-generating operation**. That is intentional. Shipping a commercial dossier built on a share-alike or non-commercial dataset is a business-ending mistake that a database constraint can prevent.
