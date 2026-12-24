CREATE TYPE "public"."answer_ending" AS ENUM('complete', 'interrupted', 'student_left');--> statement-breakpoint
ALTER TABLE "interaction_logs" ADD COLUMN "answer_ending" "answer_ending";