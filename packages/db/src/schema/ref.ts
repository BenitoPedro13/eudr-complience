/**
 * @lastro/db — ref.* shared reference tables
 *
 * These tables are NOT tenant-scoped (no org_id). They contain global data
 * written only by ingestion jobs and read by all organisations.
 *
 * Tables here:
 *   - data_source       — one row per dataset key (prodes_amazonia, etc.)
 *   - dataset_version   — one row per ingested snapshot
 *   - car_record        — national CAR registry polygons
 *   - car_record_subdiv — spatial index subdivisions for car_record
 *   - risk_feature      — all overlay layers (deforestation, embargos, etc.)
 *
 * I11: a dossier cannot reference an analysis_run whose datasets include one
 * with commercial_use_ok IS NOT TRUE. This invariant is enforced by a
 * pre-generation check in the API, not a DB constraint.
 */
import {
  bigint,
  bigserial,
  boolean,
  char,
  customType,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

/** Shorthand for timestamp with timezone — the only kind we use. */
const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

// ---------------------------------------------------------------------------
// Custom geometry type (mirrored from app.ts — cannot re-export from there
// without circular dep since app.ts imports refCarRecord)
// ---------------------------------------------------------------------------

function geometry(typmod: string) {
  return customType<{ data: string }>({
    dataType() {
      return `geometry(${typmod})`;
    },
  });
}

// ---------------------------------------------------------------------------
// data_source: one row per dataset key
// ---------------------------------------------------------------------------

/**
 * I11's structural foundation: commercial_use_ok must be true (not null, not false)
 * for any dataset used in a dossier. NULL = unresolved, blocks dossier generation.
 *
 * Data source keys as of §5 (update when a new source is added to the register):
 *   prodes_amazonia, prodes_outros_biomas, deter, mapbiomas_brasil,
 *   mapbiomas_alerta, hansen_gfc, jrc_gfc2020, icmbio_cnuc, funai_terras_indigenas,
 *   ibama_embargos, sicar_car, mte_lista_suja, ibge_municipios
 */
export const refDataSource = pgTable('data_source', {
  /** Machine-stable key. Used as FK from dataset_version. */
  key: text('key').primaryKey(),
  displayName: text('display_name').notNull(),
  /** 'INPE' | 'MapBiomas' | 'IBAMA' | 'FUNAI' | 'ICMBio' | 'UMD' | 'JRC' | 'IBGE' | 'MTE' | 'SFB' */
  authority: text('authority').notNull(),
  licence: text('licence').notNull(),
  licenceUrl: text('licence_url'),
  /**
   * NULL   = unresolved; blocks dossier generation (C-06, I11).
   * false  = confirmed non-commercial; source may not be used in any dossier.
   * true   = confirmed commercially usable.
   *
   * As of 2026-08-03:
   *   true:  mapbiomas_brasil, mapbiomas_alerta, hansen_gfc (bulk-download path), icmbio_cnuc (V-23 closed)
   *   NULL:  prodes_amazonia, prodes_outros_biomas, deter (V-28 open — ShareAlike scope)
   *          ibama_embargos (V-24 closed → set true in seed), funai_terras_indigenas (V-26 open),
   *          sicar_car (V-27 open), mte_lista_suja (V-33/V-34 open),
   *          ibge_municipios (V-27 open), jrc_gfc2020 (V-31 open)
   */
  commercialUseOk: boolean('commercial_use_ok'),
  /** Spatial resolution in metres. Null if raster resolution is not applicable. */
  spatialResM: numeric('spatial_res_m', { precision: 8, scale: 2 }),
  /**
   * Minimum mapping unit in hectares. Drives the detection-gap caveat in dossiers (§2.4).
   * [VERIFY V-29: DETER MMU is contested (3 ha vs 6.25 ha)]
   * [VERIFY V-07: PRODES Amazônia 6.25 ha confirmed; outros biomas and DETER unconfirmed]
   */
  mmuHa: numeric('mmu_ha', { precision: 8, scale: 3 }),
  notes: text('notes'),
});

// ---------------------------------------------------------------------------
// dataset_version: one row per ingested snapshot
// ---------------------------------------------------------------------------

export const refDatasetVersion = pgTable(
  'dataset_version',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sourceKey: text('source_key')
      .notNull()
      .references(() => refDataSource.key),
    /** 'PRODES 2025 consolidado', 'Collection 10', ... */
    versionLabel: text('version_label').notNull(),
    temporalFrom: date('temporal_from'),
    temporalTo: date('temporal_to'),
    retrievedAt: timestamptz('retrieved_at').notNull(),
    /** URL of the original download. */
    sourceUri: text('source_uri').notNull(),
    /** sha256 of the downloaded artefact, where feasible. */
    contentSha256: customType<{ data: Uint8Array }>({
      dataType: () => 'bytea',
    })('content_sha256'),
    /** Our archived copy in R2. */
    storageUri: text('storage_uri'),
    featureCount: bigint('feature_count', { mode: 'number' }),
    /**
     * Exactly one current version per source key.
     * Partial unique index in migration SQL.
     */
    isCurrent: boolean('is_current').notNull().default(false),
  },
  (t) => [unique('dataset_version_source_label').on(t.sourceKey, t.versionLabel)],
);

// ---------------------------------------------------------------------------
// car_record: national CAR registry polygons — shared reference data
// ---------------------------------------------------------------------------

/**
 * The UNIQUE (car_code, dataset_version_id) is deliberate: the same CAR code
 * appears in multiple snapshots with different geometry (registrations get
 * retificado). Both versions are kept. A dossier from March 2026 references
 * the March snapshot forever (D4 bitemporal principle applied to reference data).
 *
 * [VERIFY V-10: SICAR access model, per-município extract structure, status code domain AT/PE/SU/CA]
 * [VERIFY V-20: national CAR polygon count and total geometry size]
 */
export const refCarRecord = pgTable(
  'car_record',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    carCode: text('car_code').notNull(),
    uf: char('uf', { length: 2 }).notNull(),
    municipioIbge: char('municipio_ibge', { length: 7 }),
    /**
     * AT = Ativo, PE = Pendente, SU = Suspenso, CA = Cancelado.
     * [VERIFY V-10: confirm against SICAR documentation]
     */
    status: text('status'),
    condition: text('condition'),
    declaredAreaHa: numeric('declared_area_ha', { precision: 14, scale: 4 }),
    /** geometry(MultiPolygon,4326). Spatial index on car_record_subdiv. */
    geom: geometry('MultiPolygon, 4326')('geom').notNull(),
    /** ST_Area(geom::geography)/10000.0. Canonical area. */
    areaHaGeodesic: numeric('area_ha_geodesic', { precision: 14, scale: 4 }),
    datasetVersionId: uuid('dataset_version_id')
      .notNull()
      .references(() => refDatasetVersion.id),
    ingestedAt: timestamptz('ingested_at').notNull().defaultNow(),
  },
  (t) => [
    unique('car_record_code_version').on(t.carCode, t.datasetVersionId),
  ],
);

/**
 * Subdivided geometry for efficient spatial indexing (§2.3).
 * GiST index expressed in migration SQL.
 * [VERIFY V-11: benchmark 256/512/1024 vertex threshold against real CAR data]
 */
export const refCarRecordSubdiv = pgTable(
  'car_record_subdiv',
  {
    carRecordId: uuid('car_record_id')
      .notNull()
      .references(() => refCarRecord.id, { onDelete: 'cascade' }),
    partNo: integer('part_no').notNull(),
    /** geometry(Polygon,4326). GiST index in migration SQL. */
    geom: geometry('Polygon, 4326')('geom').notNull(),
  },
  (t) => [primaryKey({ columns: [t.carRecordId, t.partNo] })],
);

// ---------------------------------------------------------------------------
// risk_feature: all overlay layers
// ---------------------------------------------------------------------------

/**
 * One partitioned table for all risk layers, keyed by dataset_version_id.
 * Partitions are created per ingested version.
 *
 * D11: partitioning by dataset_version_id is operationally noisy for a solo dev;
 * benchmark the unpartitioned alternative first. The table is defined as PARTITION BY LIST
 * in the migration SQL — Drizzle cannot express PARTITION BY natively, so this
 * schema entry represents the parent table structure only.
 *
 * feature_class values: 'deforestation', 'embargo', 'indigenous_land', 'conservation_unit'
 * [VERIFY V-21: PRODES year convention Aug–Jul confirmed for Amazônia; outros biomas unconfirmed (V-30)]
 * [VERIFY V-18: Brazil risk classification standard/high/low under Art. 29 benchmarking]
 */
export const refRiskFeature = pgTable('risk_feature', {
  id: bigserial('id', { mode: 'number' }),
  datasetVersionId: uuid('dataset_version_id')
    .notNull()
    .references(() => refDatasetVersion.id),
  /**
   * 'deforestation' | 'embargo' | 'indigenous_land' | 'conservation_unit'
   */
  featureClass: text('feature_class').notNull(),
  /**
   * Clearing date / embargo date where the source provides it.
   * The 31-Dec-2020 cut-off comparison must handle NULL (source gives year only).
   * [VERIFY V-21: PRODES year convention — "PRODES 2021" is not calendar 2021]
   */
  eventDate: date('event_date'),
  eventYear: smallint('event_year'),
  attrs: jsonb('attrs').notNull().default('{}'),
  /** geometry(MultiPolygon,4326). Spatial index on each partition in migration SQL. */
  geom: geometry('MultiPolygon, 4326')('geom').notNull(),
});
