CREATE TYPE "public"."turn_discard_reason" AS ENUM('end_of_speech_unknown', 'negative_latency', 'incomplete_measurements', 'superseded', 'retrieval_failed', 'session_ended');--> statement-breakpoint
CREATE TABLE "discarded_turns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"reason" "turn_discard_reason" NOT NULL,
	"student_transcript" text NOT NULL,
	"agent_response" text,
	"stt_latency_ms" integer,
	"rag_latency_ms" integer,
	"llm_ttft_ms" integer,
	"llm_total_latency_ms" integer,
	"tts_latency_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "discarded_turns" ADD CONSTRAINT "discarded_turns_session_id_tutoring_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."tutoring_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discarded_turns_session_id_idx" ON "discarded_turns" USING btree ("session_id","created_at");