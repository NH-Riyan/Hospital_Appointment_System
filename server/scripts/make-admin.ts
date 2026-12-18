import { requireConfig } from "../src/config";
import { createDb } from "../src/db/client";
import { promoteToAdmin } from "../src/modules/users/admin-bootstrap";

async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error("usage: npm run make-admin -- <email>");
    process.exitCode = 1;
    return;
  }
  const { db, pool } = createDb(requireConfig("DATABASE_URL"));
  try {
    if (await promoteToAdmin(db, email)) {
      console.log(`${email} is now an admin`);
    } else {
      console.log("user not found; sign up first");
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
