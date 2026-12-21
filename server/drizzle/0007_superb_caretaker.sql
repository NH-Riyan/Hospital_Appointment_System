CREATE TABLE "doctor_schedule_changes" (
	"doctor_id" uuid PRIMARY KEY NOT NULL,
	"effective_from" date NOT NULL,
	"schedules" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "doctor_schedule_changes" ADD CONSTRAINT "doctor_schedule_changes_doctor_id_doctors_id_fk" FOREIGN KEY ("doctor_id") REFERENCES "public"."doctors"("id") ON DELETE cascade ON UPDATE no action;