CREATE TYPE "public"."connection_reachability" AS ENUM('not_verified', 'reachable', 'unreachable');--> statement-breakpoint
CREATE TABLE "connection_credentials" (
	"revision_id" uuid PRIMARY KEY NOT NULL,
	"sealed" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "connection_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connection_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"adapter_id" text NOT NULL,
	"endpoint" text NOT NULL,
	"needs_credential" boolean NOT NULL,
	"reachability" "connection_reachability" DEFAULT 'not_verified' NOT NULL,
	"checked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "connection_revisions_number_unique" UNIQUE("connection_id","revision")
);
--> statement-breakpoint
CREATE TABLE "connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "connection_credentials" ADD CONSTRAINT "connection_credentials_revision_id_connection_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."connection_revisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connection_revisions" ADD CONSTRAINT "connection_revisions_connection_id_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."connections"("id") ON DELETE no action ON UPDATE no action;