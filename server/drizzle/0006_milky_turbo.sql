ALTER TABLE "doctor_leaves" ADD COLUMN "emergency" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "doctors" ADD COLUMN "booking_days" smallint DEFAULT 7 NOT NULL;--> statement-breakpoint
ALTER TABLE "doctors" ADD CONSTRAINT "doctors_booking_days_check" CHECK ("doctors"."booking_days" between 1 and 7);