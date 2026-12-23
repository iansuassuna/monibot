ALTER TABLE "discarded_turns" ADD COLUMN "turn_id" uuid;--> statement-breakpoint
ALTER TABLE "interaction_logs" ADD COLUMN "turn_id" uuid;--> statement-breakpoint
ALTER TABLE "discarded_turns" ADD CONSTRAINT "discarded_turns_session_turn_unique" UNIQUE("session_id","turn_id");--> statement-breakpoint
ALTER TABLE "interaction_logs" ADD CONSTRAINT "interaction_logs_session_turn_unique" UNIQUE("session_id","turn_id");