ALTER TABLE "interaction_logs" ALTER COLUMN "stt_latency_ms" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "discarded_turns" ADD COLUMN "stt_first_partial_ms" integer;--> statement-breakpoint
ALTER TABLE "discarded_turns" ADD COLUMN "stt_finalization_ms" integer;--> statement-breakpoint
ALTER TABLE "interaction_logs" ADD COLUMN "stt_first_partial_ms" integer;--> statement-breakpoint
ALTER TABLE "interaction_logs" ADD COLUMN "stt_finalization_ms" integer;--> statement-breakpoint
ALTER TABLE "interaction_logs" ADD CONSTRAINT "interaction_logs_stt_measured" CHECK (num_nonnulls("interaction_logs"."stt_latency_ms", "interaction_logs"."stt_finalization_ms") = 1);