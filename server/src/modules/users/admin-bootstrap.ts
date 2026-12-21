import { sql } from "drizzle-orm";
import type { Db } from "../../db/client";
import { users } from "../../db/schema";

/** Sets role = admin for an existing user. Returns false when no user has that email. */
export async function promoteToAdmin(db: Db, email: string): Promise<boolean> {
  const updated = await db.update(users).set({ role: "admin" }).where(sql`lower(${users.email}) = ${email.trim().toLowerCase()}`).returning({ id: users.id });
  return updated.length > 0;
}
