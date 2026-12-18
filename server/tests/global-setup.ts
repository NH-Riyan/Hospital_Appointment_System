import path from "node:path";
import fs from "node:fs";
import EmbeddedPostgres from "embedded-postgres";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

const PORT = 54329;
const DB_NAME = "hospital_test";

let embedded: EmbeddedPostgres | undefined;

export async function setup() {
  let url = process.env.TEST_DATABASE_URL;
  if (!url) {
    const dir = path.resolve(process.cwd(), ".pgtest");
    // Remove leftovers of a crashed run so initdb starts clean.
    fs.rmSync(dir, { recursive: true, force: true });
    embedded = new EmbeddedPostgres({
      databaseDir: dir,
      user: "postgres",
      password: "postgres",
      port: PORT,
      persistent: false,
    });
    await embedded.initialise();
    await embedded.start();
    await embedded.createDatabase(DB_NAME);
    url = `postgres://postgres:postgres@localhost:${PORT}/${DB_NAME}`;
    process.env.TEST_DATABASE_URL = url;
  }

  const pool = new Pool({ connectionString: url });
  try {
    await migrate(drizzle(pool), { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  } finally {
    await pool.end();
  }
}

export async function teardown() {
  if (embedded) await embedded.stop();
}
