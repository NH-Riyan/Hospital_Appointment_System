ALTER TABLE "doctors" ADD COLUMN "pending_changes" jsonb;--> statement-breakpoint
ALTER TABLE "doctors" ADD COLUMN "pending_changes_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "doctors" ADD COLUMN "changes_review_note" text;