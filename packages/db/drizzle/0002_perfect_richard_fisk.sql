ALTER TABLE "evidence" ALTER COLUMN "byte_size" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "dataset_version" ALTER COLUMN "feature_count" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "dataset_version" ALTER COLUMN "feature_count" DROP NOT NULL;