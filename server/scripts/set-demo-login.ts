/**
 * Gives an existing account (a seeded demo patient or doctor, or a staff or
 * assistant account made with a demo email) a working login.
 *
 *   npx tsx scripts/set-demo-login.ts <email>
 *
 * The password is typed in this terminal and never shown or stored here. The
 * script creates or updates the sign-in account with that password, marks the
 * email verified, and links it to the account in the database. Admin accounts
 * are refused: an admin sets their own password.
 */
import { eq } from "drizzle-orm";
import { config, requireConfig } from "../src/config";
import { createDb, type Db } from "../src/db/client";
import { users } from "../src/db/schema";

export type LoginAdmin = {
  findUidByEmail(email: string): Promise<string | null>;
  create(input: { email: string; password: string; name: string }): Promise<string>;
  update(uid: string, input: { password: string }): Promise<void>;
};

export type LinkResult = "created" | "updated" | "not_found" | "admin" | "uid_taken";

/** Same rule as the sign-up form: at least 6 characters, with an uppercase letter, a lowercase letter and a number. */
export const MIN_PASSWORD_LENGTH = 6;

export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  if (!/[A-Z]/.test(password)) return "password must include an uppercase letter";
  if (!/[a-z]/.test(password)) return "password must include a lowercase letter";
  if (!/[0-9]/.test(password)) return "password must include a number";
  return null;
}

export async function linkDemoLogin(db: Db, auth: LoginAdmin, rawEmail: string, password: string): Promise<LinkResult> {
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);
  const email = rawEmail.trim().toLowerCase();
  const [user] = await db.select().from(users).where(eq(users.email, email));
  if (!user) return "not_found";
  if (user.role === "admin") return "admin";

  const existing = await auth.findUidByEmail(email);
  if (existing && existing !== user.firebaseUid) {
    const [other] = await db.select({ id: users.id }).from(users).where(eq(users.firebaseUid, existing));
    if (other) return "uid_taken";
  }

  let uid: string;
  if (existing) {
    await auth.update(existing, { password });
    uid = existing;
  } else {
    uid = await auth.create({ email, password, name: user.name ?? email });
  }
  if (uid !== user.firebaseUid) await db.update(users).set({ firebaseUid: uid }).where(eq(users.id, user.id));
  return existing ? "updated" : "created";
}

/** Reads a line from the terminal without echoing it. */
function askHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) {
      reject(new Error("run this in a terminal so the password can be typed hidden"));
      return;
    }
    process.stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (ch === "\u0003") {
          stdin.setRawMode(false);
          process.stdout.write("\n");
          process.exit(130);
        }
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error("usage: npx tsx scripts/set-demo-login.ts <email>");
    process.exitCode = 1;
    return;
  }
  const { cert, getApps, initializeApp } = await import("firebase-admin/app");
  const { getAuth } = await import("firebase-admin/auth");

  const { FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY } = config;
  if (!FIREBASE_PROJECT_ID || !FIREBASE_CLIENT_EMAIL || !FIREBASE_PRIVATE_KEY) {
    console.error("Firebase credentials are missing from the server settings");
    process.exitCode = 1;
    return;
  }
  const app =
    getApps()[0] ??
    initializeApp({
      credential: cert({
        projectId: FIREBASE_PROJECT_ID,
        clientEmail: FIREBASE_CLIENT_EMAIL,
        privateKey: FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
      }),
    });
  const fb = getAuth(app);
  const auth: LoginAdmin = {
    async findUidByEmail(e) {
      try {
        return (await fb.getUserByEmail(e)).uid;
      } catch (err) {
        if ((err as { code?: string })?.code === "auth/user-not-found") return null;
        throw err;
      }
    },
    async create({ email: e, password, name }) {
      return (await fb.createUser({ email: e, password, displayName: name, emailVerified: true })).uid;
    },
    async update(uid, { password }) {
      await fb.updateUser(uid, { password, emailVerified: true, disabled: false });
    },
  };

  const password = await askHidden(`New password for ${email}: `);
  const problem = passwordProblem(password);
  if (problem) {
    console.error(`${problem}; nothing changed`);
    process.exitCode = 1;
    return;
  }
  const again = await askHidden("Type it again: ");
  if (password !== again) {
    console.error("the two passwords do not match; nothing changed");
    process.exitCode = 1;
    return;
  }

  const { db, pool } = createDb(requireConfig("DATABASE_URL"));
  try {
    const result = await linkDemoLogin(db, auth, email, password);
    const messages: Record<LinkResult, string> = {
      created: `${email} can now sign in (new sign-in account created)`,
      updated: `${email} can now sign in (password updated)`,
      not_found: "no account with this email in the database; seed it or create it in the app first",
      admin: "this is an admin account; an admin sets their own password",
      uid_taken: "the sign-in account for this email is already linked to another user; nothing changed",
    };
    console.log(messages[result]);
    if (result !== "created" && result !== "updated") process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
