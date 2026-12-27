import { config, requireConfig } from "../src/config";
import { firebaseEmailVerified } from "../src/auth/verify";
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
    const result = await promoteToAdmin(db, email, firebaseEmailVerified(config));
    if (result === "promoted") {
      console.log(`${email} is now an admin`);
    } else if (result === "unverified") {
      console.log("this email is not verified yet; open the verification email first, then run this again");
      process.exitCode = 1;
    } else {
      console.log("user not found; sign up first");
      process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
