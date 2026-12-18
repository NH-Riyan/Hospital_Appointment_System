import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export function createDb(url: string) {
  const pool = new Pool({ connectionString: url });
  // Idle clients can emit errors (e.g. the server closing connections); log, don't crash.
  pool.on("error", (err) => {
    console.error("unexpected pg pool error:", err.message);
  });
  const db = drizzle(pool, { schema });
  return { db, pool };
}

export type Db = ReturnType<typeof createDb>["db"];
