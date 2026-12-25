ALTER TABLE "tutoring_sessions" ADD COLUMN "call_room_adopted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "tutoring_sessions" SET "call_room_adopted" = true WHERE "matrix_room_id" IS NOT NULL AND "livekit_room_name" NOT LIKE 'monibot-%';
