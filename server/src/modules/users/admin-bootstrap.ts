import { sql } from "drizzle-orm";
import type { Db } from "../../db/client";
import { users } from "../../db/schema";

export type PromoteResult = "promoted" | "not_found" | "unverified";

/**
 * Sets role = admin for an existing user whose sign-in email is verified.
 * Without the check, anyone could sign up with an email they don't own and be promoted.
 */
export async function promoteToAdmin(
  db: Db,
  email: string,
  isEmailVerified: (firebaseUid: string) => Promise<boolean>,
): Promise<PromoteResult> {
  const where = sql`lower(${users.email}) = ${email.trim().toLowerCase()}`;
  const [user] = await db.select({ id: users.id, firebaseUid: users.firebaseUid }).from(users).where(where);
  if (!user) return "not_found";
  if (!(await isEmailVerified(user.firebaseUid))) return "unverified";
  await db.update(users).set({ role: "admin" }).where(sql`${users.id} = ${user.id}`);
  return "promoted";
}
