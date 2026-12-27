ALTER TYPE "public"."lab_status" ADD VALUE 'paid' BEFORE 'completed';--> statement-breakpoint
ALTER TABLE "lab_orders" ADD COLUMN "paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lab_orders" ADD COLUMN "paid_amount" integer;--> statement-breakpoint
ALTER TABLE "lab_orders" ADD COLUMN "payment_method" text;--> statement-breakpoint
ALTER TABLE "lab_orders" ADD COLUMN "paid_by" uuid;--> statement-breakpoint
ALTER TABLE "lab_orders" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_paid_by_users_id_fk" FOREIGN KEY ("paid_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;