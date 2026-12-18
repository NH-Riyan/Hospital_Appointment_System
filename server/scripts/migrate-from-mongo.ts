// usage: npm run migrate:mongo -- [--dry-run] [--force]
// Reads the legacy MongoDB collections, then imports them into Postgres via importLegacy.
import { MongoClient, ServerApiVersion } from "mongodb";
import { count } from "drizzle-orm";
import { config, requireConfig } from "../src/config";
import { createDb } from "../src/db/client";
import { users } from "../src/db/schema";
import { dhakaToday } from "../src/lib/time";
import { importLegacy, type MigrationSummary, type ResolveUid } from "./mongo-import";
import type { LegacyData, LegacyDoc } from "./mongo-transform";

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const force = args.has("--force");

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/** Stringify ObjectIds so the pure transforms never touch the mongodb driver. */
function plain(doc: Record<string, unknown>): LegacyDoc {
  return { ...doc, _id: String(doc._id) };
}

async function readMongo(): Promise<LegacyData> {
  const user = process.env.DB_User;
  const pass = process.env.DB_Pass;
  if (!user || !pass) fail("DB_User and DB_Pass must be set to read the legacy MongoDB.");
  const uri = `mongodb+srv://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@cluster0.bt6mr14.mongodb.net/?appName=Cluster0`;
  const client = new MongoClient(uri, { serverApi: { version: ServerApiVersion.v1, strict: true, deprecationErrors: true } });
  await client.connect();
  try {
    const mdb = client.db("Project");
    const all = async (name: string) => (await mdb.collection(name).find({}).toArray()).map(plain);
    return {
      users: await all("users"),
      doctors: await all("doctors"),
      appointments: await all("appointments"),
      reviews: await all("reviews"),
      tests: await all("tests"),
    };
  } finally {
    await client.close();
  }
}

async function buildResolver(): Promise<{ resolveUid: ResolveUid; note?: string }> {
  const { FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY } = config;
  if (!FIREBASE_PROJECT_ID || !FIREBASE_CLIENT_EMAIL || !FIREBASE_PRIVATE_KEY) {
    if (!dryRun) fail("Firebase credentials are missing (FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY); cannot resolve uids.");
    return {
      resolveUid: async (email) => `dryrun:${email}`,
      note: "Firebase credentials missing: dry run used fake uids (dryrun:<email>); no email was skipped for lacking a Firebase account.",
    };
  }
  const { cert, getApps, initializeApp } = await import("firebase-admin/app");
  const { getAuth } = await import("firebase-admin/auth");
  const app =
    getApps()[0] ??
    initializeApp({
      credential: cert({
        projectId: FIREBASE_PROJECT_ID,
        clientEmail: FIREBASE_CLIENT_EMAIL,
        privateKey: FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
      }),
    });
  const auth = getAuth(app);
  return {
    resolveUid: async (email) => {
      try {
        return (await auth.getUserByEmail(email)).uid;
      } catch (err) {
        if ((err as { code?: string }).code === "auth/user-not-found") return null;
        throw err;
      }
    },
  };
}

function printSummary(s: MigrationSummary, note?: string) {
  console.log(`\nMigration summary${s.dryRun ? " (DRY RUN, nothing was written)" : ""}`);
  console.table(s.counts);
  console.table(s.stats);
  if (note) console.log(`\nNote: ${note}`);
  if (s.skipped.length) {
    console.log(`\nSkipped (${s.skipped.length}):`);
    for (const line of s.skipped) console.log(`  - ${line}`);
  }
  if (s.problems.length) {
    console.log(`\nProblems (${s.problems.length}):`);
    for (const line of s.problems) console.log(`  - ${line}`);
  }
}

async function main() {
  const { db, pool } = createDb(requireConfig("DATABASE_URL"));
  try {
    const [{ n }] = await db.select({ n: count() }).from(users);
    if (n > 0 && !force) {
      fail(`The users table already has ${n} row(s). Refusing to import; pass --force to run anyway.`);
    }
    const { resolveUid, note } = await buildResolver();
    const data = await readMongo();
    console.log(
      `Read ${data.users.length} users, ${data.doctors.length} doctors, ${data.appointments.length} appointments, ${data.reviews.length} reviews, ${data.tests.length} lab bookings.`,
    );
    const summary = await importLegacy(db, data, resolveUid, { dryRun, today: dhakaToday(new Date()) });
    printSummary(summary, note);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
