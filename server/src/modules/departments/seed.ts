import { departments } from "../../db/schema";
import type { Db } from "../../db/client";
import { slugify } from "./slug";

export const DEPARTMENT_NAMES = [
  "Medicine",
  "Cardiology",
  "Neurology",
  "Orthopedics",
  "Pediatrics",
  "Gynecology & Obstetrics",
  "Dermatology",
  "ENT",
  "Ophthalmology",
  "Psychiatry",
  "Urology",
  "Gastroenterology",
  "Nephrology",
  "Oncology",
  "Dentistry",
  "General Surgery",
] as const;

/** Idempotent: inserts missing departments, returns how many rows were inserted. */
export async function seedDepartments(db: Db): Promise<number> {
  const rows = await db
    .insert(departments)
    .values(DEPARTMENT_NAMES.map((name) => ({ name, slug: slugify(name) })))
    .onConflictDoNothing()
    .returning({ id: departments.id });
  return rows.length;
}
