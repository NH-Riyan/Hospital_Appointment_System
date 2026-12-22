import request from "supertest";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { departments, doctors } from "../src/db/schema";
import type { JsonChat } from "../src/lib/ai";
import { seedDepartments } from "../src/modules/departments/seed";
import { isEmergencyText, ruleSlugs } from "../src/modules/symptoms/service";
import { auth, makeDoctor, makePatient, resetDb, testDeps } from "./helpers";

let answer: () => Promise<unknown> = async () => ({ emergency: false, departments: [] });
let calls: { system: string; user: string }[] = [];
const fakeChat: JsonChat = async (system, user) => {
  calls.push({ system, user });
  return answer();
};

const deps = testDeps({ aiChat: fakeChat });
const { db } = deps;
const app = createApp(deps);
const noAiApp = createApp(testDeps({ aiChat: null }));

beforeEach(async () => {
  answer = async () => ({ emergency: false, departments: [] });
  calls = [];
  await resetDb(db);
  await seedDepartments(db);
});

async function deptId(slug: string) {
  const [d] = await db.select({ id: departments.id }).from(departments).where(eq(departments.slug, slug));
  return d.id;
}

const check = async (a: typeof app, text: unknown) => {
  const p = await makePatient(db);
  return request(a).post("/api/symptom-check").set(auth(p.user.firebaseUid)).send({ text });
};

describe("symptom check", () => {
  it("returns the AI's known departments with approved doctor counts, at most three", async () => {
    const cardio = await deptId("cardiology");
    const a = await makeDoctor(db, { status: "approved" });
    const b = await makeDoctor(db, { status: "pending" });
    await db.update(doctors).set({ departmentId: cardio }).where(eq(doctors.id, a.doctor.id));
    await db.update(doctors).set({ departmentId: cardio }).where(eq(doctors.id, b.doctor.id));
    answer = async () => ({ emergency: false, departments: ["Cardiology", "invented", "medicine", "cardiology", "neurology", "ent"] });

    const res = await check(app, "My heart races when I climb stairs");
    expect(res.status).toBe(200);
    expect(res.body.source).toBe("ai");
    expect(res.body.emergency).toBe(false);
    expect(res.body.matched).toBe(true);
    expect(res.body.departments.map((d: { slug: string }) => d.slug)).toEqual(["cardiology", "medicine", "neurology"]);
    expect(res.body.departments[0]).toMatchObject({ id: cardio, name: "Cardiology", doctorCount: 1 });
    expect(res.body.departments[1].doctorCount).toBe(0);
    // Only the text and the slugs reach the AI: no name or patient code.
    expect(JSON.parse(calls[0].user)).toEqual({
      departments: expect.arrayContaining(["cardiology", "medicine"]),
      description: "My heart races when I climb stairs",
    });
  });

  it("flags emergencies by rule even when the AI says no", async () => {
    answer = async () => ({ emergency: false, departments: ["cardiology"] });
    const res = await check(app, "sudden chest pain and sweating");
    expect(res.status).toBe(200);
    expect(res.body.emergency).toBe(true);
    expect(res.body.departments[0].slug).toBe("cardiology");
  });

  it("takes the AI's emergency flag too", async () => {
    answer = async () => ({ emergency: true, departments: ["neurology"] });
    const res = await check(app, "worst headache of my life, came on suddenly");
    expect(res.body.emergency).toBe(true);
  });

  it("falls back to rules without AI, and on a bad or failing AI answer", async () => {
    const noAi = await check(noAiApp, "itchy rash on my arm");
    expect(noAi.body).toMatchObject({ source: "rules", matched: true, emergency: false });
    expect(noAi.body.departments.map((d: { slug: string }) => d.slug)).toEqual(["dermatology"]);

    answer = async () => ({ diagnosis: "eczema" });
    const bad = await check(app, "itchy rash on my arm");
    expect(bad.body.source).toBe("rules");
    expect(bad.body.departments[0].slug).toBe("dermatology");

    answer = async () => {
      throw new Error("boom");
    };
    const failed = await check(app, "দাঁতে ব্যথা");
    expect(failed.status).toBe(200);
    expect(failed.body.departments[0].slug).toBe("dentistry");
  });

  it("suggests general Medicine when nothing matches", async () => {
    const res = await check(noAiApp, "I just feel off lately");
    expect(res.body.matched).toBe(false);
    expect(res.body.departments.map((d: { slug: string }) => d.slug)).toEqual(["medicine"]);
  });

  it("needs sign-in and a sensible text", async () => {
    const anon = await request(app).post("/api/symptom-check").send({ text: "fever" });
    expect(anon.status).toBe(401);
    expect((await check(app, "hi")).status).toBe(400);
    expect((await check(app, "x".repeat(501))).status).toBe(400);
    expect((await check(app, 42)).status).toBe(400);
    expect(calls).toHaveLength(0);
  });
});

describe("symptom rules", () => {
  it("recognises emergency signs in English and Bangla without false alarms", () => {
    for (const t of ["can't breathe", "he fainted", "having a seizure", "vomiting blood", "I want to kill myself", "বুকে ব্যথা হচ্ছে", "শ্বাসকষ্ট", "সাপে কামড়েছে সাপে কাটা"]) {
      expect(isEmergencyText(t), t).toBe(true);
    }
    for (const t of ["mild cough for a week", "pimples on my face", "back pain after work", "pain when I swallowed food", "জ্বর আর কাশি"]) {
      expect(isEmergencyText(t), t).toBe(false);
    }
  });

  it("maps common words to departments", () => {
    expect(ruleSlugs("my baby has fever")).toEqual(["pediatrics", "medicine"]);
    expect(ruleSlugs("চোখ লাল")).toEqual(["ophthalmology"]);
    expect(ruleSlugs("burning urine")).toEqual(["urology"]);
  });
});
