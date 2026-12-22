ALTER TYPE "public"."role" ADD VALUE 'assistant';--> statement-breakpoint
CREATE TABLE "doctor_assistants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"doctor_id" uuid NOT NULL,
	"email" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "doctor_assistants_doctor_email_unique" UNIQUE("doctor_id","email")
);
--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "checked_in_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "doctor_assistants" ADD CONSTRAINT "doctor_assistants_doctor_id_doctors_id_fk" FOREIGN KEY ("doctor_id") REFERENCES "public"."doctors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "doctor_assistants_email_idx" ON "doctor_assistants" USING btree ("email");