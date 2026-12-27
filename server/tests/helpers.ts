import { randomUUID } from "node:crypto";
import type { Express } from "express";
import request from "supertest";
import { sql } from "drizzle-orm";
import { createDb, type Db } from "../src/db/client";
import { appointments, doctors, doctorSchedules, labTests, patients, users } from "../src/db/schema";
import { LAB_TEST_SEED } from "../src/modules/lab-orders/catalog";
import type { AppDeps } from "../src/app";
import type { FileStorage } from "../src/storage/storage";
import type { TokenVerifier } from "../src/auth/verify";

let shared: { db: Db } | undefined;

export function getTestDb(): Db {
  if (!shared) {
    const url = process.env.TEST_DATABASE_URL;
    if (!url) throw new Error("TEST_DATABASE_URL is not set (globalSetup did not run)");
    shared = createDb(url);
  }
  return shared.db;
}

export async function resetDb(db: Db) {
  await db.execute(sql`
    TRUNCATE audit_logs, notifications, doctor_reviews, prescriptions, appointment_records, medical_records, lab_orders, appointments, doctor_documents,
      doctor_schedules, doctor_schedule_changes, doctor_leaves, doctors, departments, patients, site_reviews, lab_tests, users RESTART IDENTITY CASCADE`);
  await db.execute(sql`ALTER SEQUENCE patient_code_seq RESTART WITH 1`);
  await db.insert(labTests).values([...LAB_TEST_SEED]);
}

export const fakeVerifier: TokenVerifier = async (token) => {
  if (!token.startsWith("test:") || token.length === 5) throw new Error("invalid token");
  // "test:<uid>~at=<seconds>" models a token from a sign-in (or password re-check) at that time.
  const [uid, at] = token.slice(5).split("~at=");
  if (!uid) throw new Error("invalid token");
  // uids starting with "unverified" model an email/password account whose inbox is not confirmed yet
  return {
    uid,
    email: `${uid}@test.local`,
    emailVerified: !uid.startsWith("unverified"),
    authTime: at ? Number(at) : undefined,
  };
};

/** Bearer header for a test user; pass signedInAt for a token from a recent sign-in. */
export const auth = (uid: string, signedInAt?: Date) => ({
  Authorization: `Bearer test:${uid}${signedInAt ? `~at=${Math.floor(signedInAt.getTime() / 1000)}` : ""}`,
});

export function fakeStorage(): FileStorage & { files: Map<string, Buffer> } {
  const files = new Map<string, Buffer>();
  return {
    files,
    async put(file, folder) {
      const key = `${folder}/${randomUUID()}-${file.originalName}`;
      files.set(key, file.buffer);
      return { key };
    },
    signedUrl: (key, ttl) => `https://files.test/${key}?ttl=${ttl}`,
    async remove(key) {
      files.delete(key);
    },
  };
}

// 2026-12-18 12:00 Asia/Dhaka (a Friday)
export const FIXED_NOW = new Date("2026-12-18T06:00:00Z");

export function testDeps(overrides: Partial<AppDeps> = {}): AppDeps {
  return {
    db: getTestDb(),
    verifyToken: fakeVerifier,
    storage: fakeStorage(),
    now: () => FIXED_NOW,
    rateLimit: false,
    ...overrides,
  };
}

export async function makePatient(db: Db, uid: string = randomUUID()) {
  const [user] = await db
    .insert(users)
    .values({ firebaseUid: uid, email: `${uid}@test.local`, role: "patient", name: `Patient ${uid.slice(0, 6)}` })
    .returning();
  const [patient] = await db
    .insert(patients)
    .values({ accountUserId: user.id, relation: "self", fullName: user.name })
    .returning();
  return { user, patient };
}

export type ScheduleInput = {
  weekday: number;
  startTime: string;
  endTime: string;
  maxPatients: number;
  avgMinutes: number;
};

export async function makeDoctor(
  db: Db,
  opts: {
    status?: "draft" | "pending" | "approved" | "rejected" | "suspended";
    fee?: number;
    reviewFee?: number;
    schedules?: ScheduleInput[];
  } = {},
) {
  const uid = randomUUID();
  const [user] = await db
    .insert(users)
    .values({ firebaseUid: uid, email: `${uid}@test.local`, role: "doctor", name: `Dr ${uid.slice(0, 6)}` })
    .returning();
  const [doctor] = await db
    .insert(doctors)
    .values({
      userId: user.id,
      status: opts.status ?? "approved",
      consultationFee: opts.fee ?? 800,
      reportReviewFee: opts.reviewFee ?? 300,
    })
    .returning();
  if (opts.schedules?.length) {
    await db.insert(doctorSchedules).values(opts.schedules.map((s) => ({ ...s, doctorId: doctor.id })));
  }
  return { user, doctor };
}

/** A lab staff account: takes payments, uploads reports and cancels lab orders. */
export async function makeStaff(db: Db) {
  const uid = randomUUID();
  const [user] = await db
    .insert(users)
    .values({ firebaseUid: uid, email: `${uid}@test.local`, role: "staff", name: "Lab Staff" })
    .returning();
  return { user };
}

export async function makeAdmin(db: Db) {
  const uid = randomUUID();
  const [user] = await db
    .insert(users)
    .values({ firebaseUid: uid, email: `${uid}@test.local`, role: "admin", name: "Admin" })
    .returning();
  return { user };
}

/**
 * A completed consultation in the past, which makes a report review with the same
 * doctor bookable for the next 14 days. Default date: two days before FIXED_NOW.
 */
export async function pastConsultation(
  db: Db,
  p: { patientId: string; doctorId: string; userId: string; date?: string; serialNo?: number },
) {
  const [row] = await db
    .insert(appointments)
    .values({
      patientId: p.patientId,
      doctorId: p.doctorId,
      bookedByUserId: p.userId,
      date: p.date ?? "2026-12-16",
      serialNo: p.serialNo ?? 1,
      type: "consultation",
      fee: 500,
      status: "completed",
    })
    .returning({ id: appointments.id });
  return row.id;
}

/** Takes payment for a pending lab order (a report can only be uploaded once the order is paid). */
export function payLabOrder(app: Express, uid: string, orderId: string, method: "cash" | "card" | "bkash" = "cash") {
  return request(app).post(`/api/admin/lab-orders/${orderId}/payment`).set(auth(uid)).send({ method });
}
