ALTER TABLE "connection_revisions" ADD COLUMN "problem" text;--> statement-breakpoint
ALTER TABLE "connection_revisions" ADD COLUMN "credential_proved" boolean;--> statement-breakpoint
ALTER TABLE "connection_revisions" ADD COLUMN "models" jsonb DEFAULT '[]'::jsonb NOT NULL;