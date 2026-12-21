ALTER TABLE "lab_orders" ADD COLUMN "appointment_id" uuid;--> statement-breakpoint
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lab_orders_appointment_idx" ON "lab_orders" USING btree ("appointment_id");