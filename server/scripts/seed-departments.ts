import { requireConfig } from "../src/config";
import { createDb } from "../src/db/client";
import { seedDepartments } from "../src/modules/departments/seed";

async function main() {
  const { db, pool } = createDb(requireConfig("DATABASE_URL"));
  try {
    const inserted = await seedDepartments(db);
    console.log(`seeded ${inserted} new department(s)`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
