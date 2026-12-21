CREATE TABLE "prescriptions" (
	"appointment_id" uuid PRIMARY KEY NOT NULL,
	"diagnosis" text,
	"medicines" jsonb NOT NULL,
	"tests" jsonb NOT NULL,
	"advice" text,
	"follow_up_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE cascade ON UPDATE no action;