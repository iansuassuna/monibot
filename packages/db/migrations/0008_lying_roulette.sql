ALTER TABLE "user_evaluations" ADD COLUMN "tam_perceived_usefulness_answers" jsonb;--> statement-breakpoint
ALTER TABLE "user_evaluations" ADD COLUMN "tam_perceived_ease_of_use_answers" jsonb;--> statement-breakpoint
ALTER TABLE "user_evaluations" ADD CONSTRAINT "user_evaluations_session_user_unique" UNIQUE("session_id","user_id");