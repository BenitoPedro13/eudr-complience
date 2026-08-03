-- Extensions must be enabled before any objects that depend on them.
-- postgis: geometry types used throughout the schema
-- pgcrypto: gen_random_uuid(), sha256 via digest()
-- btree_gist: exclusion constraint on plot_geometry (I3)
-- citext: case-insensitive email in app_user
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TYPE "public"."actor_type" AS ENUM('user', 'system', 'job');--> statement-breakpoint
CREATE TYPE "public"."analysis_scope" AS ENUM('plot', 'property', 'portfolio', 'shipment');--> statement-breakpoint
CREATE TYPE "public"."commodity" AS ENUM('coffee', 'cocoa', 'soy', 'cattle', 'palm', 'rubber', 'wood');--> statement-breakpoint
CREATE TYPE "public"."finding_severity" AS ENUM('info', 'warning', 'blocking');--> statement-breakpoint
CREATE TYPE "public"."geometry_source" AS ENUM('car_import', 'user_upload', 'field_polygon', 'field_point', 'manual_draw', 'derived');--> statement-breakpoint
CREATE TYPE "public"."match_relation" AS ENUM('same_property', 'plot_within_car', 'car_within_plot', 'partial_overlap', 'no_relation');--> statement-breakpoint
CREATE TYPE "public"."membership_role" AS ENUM('owner', 'compliance_officer', 'field_agent', 'viewer');--> statement-breakpoint
CREATE TYPE "public"."org_type" AS ENUM('cooperativa', 'exportador', 'trader', 'importador_ue', 'outro');--> statement-breakpoint
CREATE TYPE "public"."verdict" AS ENUM('compliant', 'needs_review', 'non_compliant', 'insufficient_data');--> statement-breakpoint
CREATE TABLE "analysis_result" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"analysis_run_id" uuid NOT NULL,
	"plot_geometry_id" uuid NOT NULL,
	"verdict" "verdict" NOT NULL,
	"verdict_reason" text NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "analysis_result_run_geometry" UNIQUE("analysis_run_id","plot_geometry_id")
);
--> statement-breakpoint
CREATE TABLE "analysis_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"scope" "analysis_scope" NOT NULL,
	"scope_ref_id" uuid,
	"code_version_sha" text NOT NULL,
	"ruleset_version" text NOT NULL,
	"config" jsonb NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"status" text DEFAULT 'running' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "analysis_run_dataset" (
	"analysis_run_id" uuid NOT NULL,
	"dataset_version_id" uuid NOT NULL,
	CONSTRAINT "analysis_run_dataset_analysis_run_id_dataset_version_id_pk" PRIMARY KEY("analysis_run_id","dataset_version_id")
);
--> statement-breakpoint
CREATE TABLE "app_user" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" "citext" NOT NULL,
	"full_name" text NOT NULL,
	"locale" text DEFAULT 'pt-BR' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"disabled_at" timestamp with time zone,
	CONSTRAINT "app_user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "audit_event" (
	"seq" bigserial PRIMARY KEY NOT NULL,
	"org_id" uuid,
	"actor_type" "actor_type" NOT NULL,
	"actor_id" text NOT NULL,
	"action" text NOT NULL,
	"subject_type" text NOT NULL,
	"subject_id" uuid,
	"payload" jsonb DEFAULT '{}' NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"prev_hash" "bytea",
	"hash" "bytea" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "car_match" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"plot_geometry_id" uuid NOT NULL,
	"car_record_id" uuid NOT NULL,
	"iou" numeric(6, 5) NOT NULL,
	"containment_plot_in_car" numeric(6, 5) NOT NULL,
	"containment_car_in_plot" numeric(6, 5) NOT NULL,
	"hausdorff_m" numeric(10, 2),
	"centroid_offset_m" numeric(10, 2),
	"area_ratio" numeric(10, 5),
	"area_discrepancy_pct" numeric(8, 4),
	"inferred_relation" "match_relation" NOT NULL,
	"confidence" numeric(5, 4) NOT NULL,
	"rank" integer NOT NULL,
	"review_status" text DEFAULT 'pending' NOT NULL,
	"reviewed_by_user_id" uuid,
	"reviewed_at" timestamp with time zone,
	"review_note" text,
	"scorer_version" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "car_match_geometry_record_scorer" UNIQUE("plot_geometry_id","car_record_id","scorer_version")
);
--> statement-breakpoint
CREATE TABLE "delivery" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"producer_id" uuid NOT NULL,
	"plot_id" uuid,
	"commodity" "commodity" NOT NULL,
	"harvest_year" smallint NOT NULL,
	"delivered_at" date NOT NULL,
	"quantity_kg" numeric(14, 3) NOT NULL,
	"quality_grade" text,
	"doc_type" text,
	"doc_ref" text,
	"doc_evidence_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dossier" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"shipment_id" uuid NOT NULL,
	"analysis_run_id" uuid NOT NULL,
	"manifest" jsonb NOT NULL,
	"content_sha256" "bytea" NOT NULL,
	"pdf_evidence_id" uuid,
	"share_token" text,
	"share_expires_at" timestamp with time zone,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"generated_by_user_id" uuid,
	"superseded_by" uuid,
	CONSTRAINT "dossier_share_token_unique" UNIQUE("share_token")
);
--> statement-breakpoint
CREATE TABLE "evidence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sha256" "bytea" NOT NULL,
	"byte_size" bigserial NOT NULL,
	"media_type" text NOT NULL,
	"storage_uri" text NOT NULL,
	"origin_uri" text,
	"retrieved_at" timestamp with time zone NOT NULL,
	"retrieved_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evidence_sha256_unique" UNIQUE("sha256")
);
--> statement-breakpoint
CREATE TABLE "evidence_link" (
	"evidence_id" uuid NOT NULL,
	"subject_type" text NOT NULL,
	"subject_id" uuid NOT NULL,
	"role" text NOT NULL,
	CONSTRAINT "evidence_link_evidence_id_subject_type_subject_id_role_pk" PRIMARY KEY("evidence_id","subject_type","subject_id","role")
);
--> statement-breakpoint
CREATE TABLE "finding" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"analysis_result_id" uuid NOT NULL,
	"dataset_version_id" uuid NOT NULL,
	"finding_type" text NOT NULL,
	"severity" "finding_severity" NOT NULL,
	"overlap_area_ha" numeric(14, 4),
	"overlap_pct" numeric(7, 4),
	"event_date_min" date,
	"event_date_max" date,
	"detail" jsonb DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lot" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"code" text NOT NULL,
	"commodity" "commodity" NOT NULL,
	"product_form" text NOT NULL,
	"quantity_kg" numeric(14, 3) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lot_org_code" UNIQUE("org_id","code")
);
--> statement-breakpoint
CREATE TABLE "lot_input" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"lot_id" uuid NOT NULL,
	"src_delivery_id" uuid,
	"src_lot_id" uuid,
	"quantity_kg" numeric(14, 3) NOT NULL,
	"yield_factor" numeric(8, 6) DEFAULT '1.000000' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "membership" (
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "membership_role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "membership_org_id_user_id_pk" PRIMARY KEY("org_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "organization" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"legal_name" text NOT NULL,
	"trade_name" text,
	"cnpj" char(14),
	"org_type" "org_type" NOT NULL,
	"country" char(2) DEFAULT 'BR' NOT NULL,
	"locale" text DEFAULT 'pt-BR' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "organization_cnpj_unique" UNIQUE("cnpj")
);
--> statement-breakpoint
CREATE TABLE "plot" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"name" text NOT NULL,
	"commodity" "commodity" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "plot_geometry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"plot_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"geom" geometry(MultiPolygon, 4326),
	"point" geometry(Point, 4326),
	"representation" text NOT NULL,
	"source" geometry_source NOT NULL,
	"source_crs" integer NOT NULL,
	"source_file_evidence_id" uuid,
	"captured_at" timestamp with time zone,
	"captured_by_user_id" uuid,
	"raw_geom" geometry(Geometry, 4326),
	"repair_log" jsonb DEFAULT '[]' NOT NULL,
	"simplify_tolerance_m" numeric(6, 2),
	"vertex_count" integer NOT NULL,
	"was_repaired" boolean DEFAULT false NOT NULL,
	"repair_area_delta_pct" numeric(8, 4),
	"area_ha_geodesic" numeric(14, 4),
	"area_ha_albers" numeric(14, 4),
	"gps_accuracy_p50_m" numeric(6, 2),
	"gps_accuracy_p95_m" numeric(6, 2),
	"valid_from" date NOT NULL,
	"valid_to" date,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"superseded_by" uuid,
	"status" text DEFAULT 'active' NOT NULL,
	CONSTRAINT "plot_geometry_plot_version" UNIQUE("plot_id","version")
);
--> statement-breakpoint
CREATE TABLE "plot_geometry_subdiv" (
	"geometry_id" uuid NOT NULL,
	"part_no" integer NOT NULL,
	"geom" geometry(Polygon, 4326) NOT NULL,
	CONSTRAINT "plot_geometry_subdiv_geometry_id_part_no_pk" PRIMARY KEY("geometry_id","part_no")
);
--> statement-breakpoint
CREATE TABLE "producer" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"external_ref" text,
	"full_name" text NOT NULL,
	"doc_type" text,
	"doc_number" text,
	"doc_number_hash" "bytea",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "producer_org_external_ref" UNIQUE("org_id","external_ref")
);
--> statement-breakpoint
CREATE TABLE "property" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"producer_id" uuid,
	"name" text NOT NULL,
	"car_code" text,
	"municipio_ibge" char(7),
	"uf" char(2),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "shipment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"buyer_name" text NOT NULL,
	"buyer_country" char(2) NOT NULL,
	"buyer_eori" text,
	"hs_code" text NOT NULL,
	"container_ref" text,
	"invoice_ref" text,
	"shipped_at" date,
	"status" text DEFAULT 'draft' NOT NULL,
	CONSTRAINT "shipment_org_ref" UNIQUE("org_id","reference")
);
--> statement-breakpoint
CREATE TABLE "shipment_line" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"shipment_id" uuid NOT NULL,
	"lot_id" uuid NOT NULL,
	"quantity_kg" numeric(14, 3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "car_record" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"car_code" text NOT NULL,
	"uf" char(2) NOT NULL,
	"municipio_ibge" char(7),
	"status" text,
	"condition" text,
	"declared_area_ha" numeric(14, 4),
	"geom" geometry(MultiPolygon, 4326) NOT NULL,
	"area_ha_geodesic" numeric(14, 4),
	"dataset_version_id" uuid NOT NULL,
	"ingested_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "car_record_code_version" UNIQUE("car_code","dataset_version_id")
);
--> statement-breakpoint
CREATE TABLE "car_record_subdiv" (
	"car_record_id" uuid NOT NULL,
	"part_no" integer NOT NULL,
	"geom" geometry(Polygon, 4326) NOT NULL,
	CONSTRAINT "car_record_subdiv_car_record_id_part_no_pk" PRIMARY KEY("car_record_id","part_no")
);
--> statement-breakpoint
CREATE TABLE "data_source" (
	"key" text PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	"authority" text NOT NULL,
	"licence" text NOT NULL,
	"licence_url" text,
	"commercial_use_ok" boolean,
	"spatial_res_m" numeric(8, 2),
	"mmu_ha" numeric(8, 3),
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "dataset_version" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_key" text NOT NULL,
	"version_label" text NOT NULL,
	"temporal_from" date,
	"temporal_to" date,
	"retrieved_at" timestamp with time zone NOT NULL,
	"source_uri" text NOT NULL,
	"content_sha256" "bytea",
	"storage_uri" text,
	"feature_count" bigserial NOT NULL,
	"is_current" boolean DEFAULT false NOT NULL,
	CONSTRAINT "dataset_version_source_label" UNIQUE("source_key","version_label")
);
--> statement-breakpoint
CREATE TABLE "risk_feature" (
	"id" bigserial NOT NULL,
	"dataset_version_id" uuid NOT NULL,
	"feature_class" text NOT NULL,
	"event_date" date,
	"event_year" smallint,
	"attrs" jsonb DEFAULT '{}' NOT NULL,
	"geom" geometry(MultiPolygon, 4326) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "analysis_result" ADD CONSTRAINT "analysis_result_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analysis_result" ADD CONSTRAINT "analysis_result_analysis_run_id_analysis_run_id_fk" FOREIGN KEY ("analysis_run_id") REFERENCES "public"."analysis_run"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analysis_result" ADD CONSTRAINT "analysis_result_plot_geometry_id_plot_geometry_id_fk" FOREIGN KEY ("plot_geometry_id") REFERENCES "public"."plot_geometry"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analysis_run" ADD CONSTRAINT "analysis_run_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analysis_run_dataset" ADD CONSTRAINT "analysis_run_dataset_analysis_run_id_analysis_run_id_fk" FOREIGN KEY ("analysis_run_id") REFERENCES "public"."analysis_run"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analysis_run_dataset" ADD CONSTRAINT "analysis_run_dataset_dataset_version_id_dataset_version_id_fk" FOREIGN KEY ("dataset_version_id") REFERENCES "public"."dataset_version"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_match" ADD CONSTRAINT "car_match_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_match" ADD CONSTRAINT "car_match_plot_geometry_id_plot_geometry_id_fk" FOREIGN KEY ("plot_geometry_id") REFERENCES "public"."plot_geometry"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_match" ADD CONSTRAINT "car_match_car_record_id_car_record_id_fk" FOREIGN KEY ("car_record_id") REFERENCES "public"."car_record"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_match" ADD CONSTRAINT "car_match_reviewed_by_user_id_app_user_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery" ADD CONSTRAINT "delivery_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery" ADD CONSTRAINT "delivery_producer_id_producer_id_fk" FOREIGN KEY ("producer_id") REFERENCES "public"."producer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery" ADD CONSTRAINT "delivery_plot_id_plot_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plot"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery" ADD CONSTRAINT "delivery_doc_evidence_id_evidence_id_fk" FOREIGN KEY ("doc_evidence_id") REFERENCES "public"."evidence"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier" ADD CONSTRAINT "dossier_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier" ADD CONSTRAINT "dossier_shipment_id_shipment_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier" ADD CONSTRAINT "dossier_analysis_run_id_analysis_run_id_fk" FOREIGN KEY ("analysis_run_id") REFERENCES "public"."analysis_run"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier" ADD CONSTRAINT "dossier_pdf_evidence_id_evidence_id_fk" FOREIGN KEY ("pdf_evidence_id") REFERENCES "public"."evidence"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier" ADD CONSTRAINT "dossier_generated_by_user_id_app_user_id_fk" FOREIGN KEY ("generated_by_user_id") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_link" ADD CONSTRAINT "evidence_link_evidence_id_evidence_id_fk" FOREIGN KEY ("evidence_id") REFERENCES "public"."evidence"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finding" ADD CONSTRAINT "finding_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finding" ADD CONSTRAINT "finding_analysis_result_id_analysis_result_id_fk" FOREIGN KEY ("analysis_result_id") REFERENCES "public"."analysis_result"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finding" ADD CONSTRAINT "finding_dataset_version_id_dataset_version_id_fk" FOREIGN KEY ("dataset_version_id") REFERENCES "public"."dataset_version"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lot" ADD CONSTRAINT "lot_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lot_input" ADD CONSTRAINT "lot_input_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lot_input" ADD CONSTRAINT "lot_input_lot_id_lot_id_fk" FOREIGN KEY ("lot_id") REFERENCES "public"."lot"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lot_input" ADD CONSTRAINT "lot_input_src_delivery_id_delivery_id_fk" FOREIGN KEY ("src_delivery_id") REFERENCES "public"."delivery"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lot_input" ADD CONSTRAINT "lot_input_src_lot_id_lot_id_fk" FOREIGN KEY ("src_lot_id") REFERENCES "public"."lot"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plot" ADD CONSTRAINT "plot_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plot" ADD CONSTRAINT "plot_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."property"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plot_geometry" ADD CONSTRAINT "plot_geometry_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plot_geometry" ADD CONSTRAINT "plot_geometry_plot_id_plot_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plot"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plot_geometry" ADD CONSTRAINT "plot_geometry_source_file_evidence_id_evidence_id_fk" FOREIGN KEY ("source_file_evidence_id") REFERENCES "public"."evidence"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plot_geometry" ADD CONSTRAINT "plot_geometry_captured_by_user_id_app_user_id_fk" FOREIGN KEY ("captured_by_user_id") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plot_geometry_subdiv" ADD CONSTRAINT "plot_geometry_subdiv_geometry_id_plot_geometry_id_fk" FOREIGN KEY ("geometry_id") REFERENCES "public"."plot_geometry"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "producer" ADD CONSTRAINT "producer_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property" ADD CONSTRAINT "property_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property" ADD CONSTRAINT "property_producer_id_producer_id_fk" FOREIGN KEY ("producer_id") REFERENCES "public"."producer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment" ADD CONSTRAINT "shipment_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_line" ADD CONSTRAINT "shipment_line_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_line" ADD CONSTRAINT "shipment_line_shipment_id_shipment_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_line" ADD CONSTRAINT "shipment_line_lot_id_lot_id_fk" FOREIGN KEY ("lot_id") REFERENCES "public"."lot"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_record" ADD CONSTRAINT "car_record_dataset_version_id_dataset_version_id_fk" FOREIGN KEY ("dataset_version_id") REFERENCES "public"."dataset_version"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_record_subdiv" ADD CONSTRAINT "car_record_subdiv_car_record_id_car_record_id_fk" FOREIGN KEY ("car_record_id") REFERENCES "public"."car_record"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dataset_version" ADD CONSTRAINT "dataset_version_source_key_data_source_key_fk" FOREIGN KEY ("source_key") REFERENCES "public"."data_source"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_feature" ADD CONSTRAINT "risk_feature_dataset_version_id_dataset_version_id_fk" FOREIGN KEY ("dataset_version_id") REFERENCES "public"."dataset_version"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "property_org_car_code_idx" ON "property" USING btree ("org_id","car_code");