import { requireConfig } from "../src/config";
import { createDb } from "../src/db/client";
import { seedDepartments } from "../src/modules/departments/seed";
import { seedDemoDoctors } from "../src/modules/doctors/demo-seed";

async function main() {
  const { db, pool } = createDb(requireConfig("DATABASE_URL"));
  try {
    await seedDepartments(db);
    const inserted = await seedDemoDoctors(db);
    console.log(`seeded ${inserted} demo doctor(s)`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
