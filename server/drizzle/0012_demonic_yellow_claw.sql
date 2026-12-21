ALTER TYPE "public"."notification_kind" ADD VALUE 'visit_reminder';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'follow_up_due';--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "ref_key" text;--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_user_ref_key_unique" ON "notifications" USING btree ("user_id","ref_key") WHERE "notifications"."ref_key" IS NOT NULL;