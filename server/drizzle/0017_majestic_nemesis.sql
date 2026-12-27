CREATE TABLE "lab_tests" (
	"code" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"price" integer NOT NULL,
	"category" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"ever_ordered" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "lab_tests_name_lower_unique" ON "lab_tests" USING btree (lower("name"));
--> statement-breakpoint
INSERT INTO "lab_tests" ("code", "name", "price", "category") VALUES
	('cbc', 'Complete Blood Count (CBC)', 500, 'blood_test'),
	('lipid-profile', 'Lipid Profile', 800, 'blood_test'),
	('lft', 'Liver Function Test (LFT)', 750, 'blood_test'),
	('kft', 'Kidney Function Test (KFT)', 700, 'blood_test'),
	('thyroid-profile', 'Thyroid Profile (T3, T4, TSH)', 1200, 'blood_test'),
	('blood-sugar-fasting', 'Blood Sugar (Fasting)', 300, 'blood_test'),
	('hba1c', 'HbA1c (Diabetes)', 600, 'blood_test'),
	('urine-routine', 'Urine Routine & Microscopy', 400, 'other'),
	('vitamin-d', 'Vitamin D Total', 1500, 'blood_test'),
	('vitamin-b12', 'Vitamin B12', 1200, 'blood_test'),
	('crp', 'CRP (C-Reactive Protein)', 550, 'blood_test'),
	('ecg', 'ECG', 400, 'other'),
	('ultrasound-abdomen', 'Ultrasound (Abdomen)', 1800, 'other'),
	('xray-chest-pa', 'X-Ray Chest PA View', 600, 'xray');
--> statement-breakpoint
UPDATE "lab_tests" t SET "ever_ordered" = true WHERE EXISTS (SELECT 1 FROM "lab_orders" o, jsonb_array_elements(o."tests") e WHERE e->>'name' = t."name");
