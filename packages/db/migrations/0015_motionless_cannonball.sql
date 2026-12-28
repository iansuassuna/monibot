CREATE TABLE "pipeline_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pipeline_key" text NOT NULL,
	"version" integer NOT NULL,
	"name" text NOT NULL,
	"config" jsonb NOT NULL,
	"fingerprint" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pipeline_versions_key_version_unique" UNIQUE("pipeline_key","version"),
	CONSTRAINT "pipeline_versions_key_fingerprint_unique" UNIQUE("pipeline_key","fingerprint")
);
--> statement-breakpoint
ALTER TABLE "tutoring_sessions" ADD COLUMN "pipeline_version_id" uuid;--> statement-breakpoint
ALTER TABLE "tutoring_sessions" ADD COLUMN "pipeline" jsonb;--> statement-breakpoint
ALTER TABLE "tutoring_sessions" ADD COLUMN "creation_request_id" uuid;--> statement-breakpoint
ALTER TABLE "tutoring_sessions" ADD CONSTRAINT "tutoring_sessions_pipeline_version_id_pipeline_versions_id_fk" FOREIGN KEY ("pipeline_version_id") REFERENCES "public"."pipeline_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutoring_sessions" ADD CONSTRAINT "tutoring_sessions_creation_request_unique" UNIQUE("creation_request_id");