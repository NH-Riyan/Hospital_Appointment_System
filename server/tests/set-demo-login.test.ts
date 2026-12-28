import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { linkDemoLogin, type LoginAdmin } from "../scripts/set-demo-login";
import { users } from "../src/db/schema";
import { getTestDb, makeAdmin, makePatient, makeStaff, resetDb } from "./helpers";

const db = getTestDb();

beforeEach(async () => {
  await resetDb(db);
});

function fakeAuth(existing: Record<string, string> = {}) {
  const calls: string[] = [];
  const auth: LoginAdmin = {
    async findUidByEmail(email) {
      return existing[email] ?? null;
    },
    async create({ email }) {
      calls.push(`create:${email}`);
      return `fb-${email}`;
    },
    async update(uid) {
      calls.push(`update:${uid}`);
    },
  };
  return { auth, calls };
}

async function uidOf(id: string) {
  const [row] = await db.select({ uid: users.firebaseUid }).from(users).where(eq(users.id, id));
  return row.uid;
}

describe("set-demo-login script", () => {
  it("creates a sign-in account for a seeded user and links its uid", async () => {
    const { user } = await makePatient(db, "demo-patient-01");
    const { auth, calls } = fakeAuth();
    expect(await linkDemoLogin(db, auth, ` ${user.email.toUpperCase()} `, "Demo123")).toBe("created");
    expect(calls).toEqual([`create:${user.email}`]);
    expect(await uidOf(user.id)).toBe(`fb-${user.email}`);
  });

  it("updates the password of an existing sign-in account, such as a staff member added by the admin", async () => {
    const { user } = await makeStaff(db);
    const { auth, calls } = fakeAuth({ [user.email]: user.firebaseUid });
    expect(await linkDemoLogin(db, auth, user.email, "Demo123")).toBe("updated");
    expect(calls).toEqual([`update:${user.firebaseUid}`]);
    expect(await uidOf(user.id)).toBe(user.firebaseUid);
  });

  it("refuses admins, unknown emails, short passwords and a uid linked to someone else", async () => {
    const { user: admin } = await makeAdmin(db);
    const { user } = await makePatient(db);
    const { user: other } = await makePatient(db);
    const { auth, calls } = fakeAuth({ [user.email]: other.firebaseUid });
    expect(await linkDemoLogin(db, auth, admin.email, "Demo123")).toBe("admin");
    expect(await linkDemoLogin(db, auth, "nobody@demo.medicare.test", "Demo123")).toBe("not_found");
    await expect(linkDemoLogin(db, auth, user.email, "Ab1")).rejects.toThrow(/at least 6/);
    await expect(linkDemoLogin(db, auth, user.email, "demo123")).rejects.toThrow(/uppercase/);
    await expect(linkDemoLogin(db, auth, user.email, "DEMO123")).rejects.toThrow(/lowercase/);
    await expect(linkDemoLogin(db, auth, user.email, "Demoxyz")).rejects.toThrow(/number/);
    expect(await linkDemoLogin(db, auth, user.email, "Demo123")).toBe("uid_taken");
    expect(calls).toEqual([]);
    expect(await uidOf(user.id)).toBe(user.firebaseUid);
  });
});
