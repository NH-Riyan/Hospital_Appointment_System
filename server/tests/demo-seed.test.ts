import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { doctors, doctorSchedules, users } from "../src/db/schema";
import { seedDepartments } from "../src/modules/departments/seed";
import { seedDemoDoctors } from "../src/modules/doctors/demo-seed";
import { resetDb, testDeps } from "./helpers";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

describe("seedDemoDoctors", () => {
  beforeEach(() => resetDb(db));

  it("seeds 12 approved demo doctors with >=3 schedules each and is idempotent", async () => {
    await seedDepartments(db);
    expect(await seedDemoDoctors(db)).toBe(12);
    expect(await seedDemoDoctors(db)).toBe(0);

    const docRows = await db.select().from(doctors);
    expect(docRows).toHaveLength(12);
    expect(docRows.every((d) => d.status === "approved" && d.approvedAt !== null)).toBe(true);
    expect(new Set(docRows.map((d) => d.departmentId).filter(Boolean)).size).toBeGreaterThanOrEqual(8);

    const schedRows = await db.select().from(doctorSchedules);
    const countsByDoctor = new Map<string, number>();
    for (const s of schedRows) {
      countsByDoctor.set(s.doctorId, (countsByDoctor.get(s.doctorId) ?? 0) + 1);
    }
    for (const d of docRows) {
      expect(countsByDoctor.get(d.id) ?? 0).toBeGreaterThanOrEqual(3);
    }

    const userRows = await db.select().from(users);
    expect(userRows).toHaveLength(12);
    for (const u of userRows) {
      expect(u.role).toBe("doctor");
      expect(u.firebaseUid).toMatch(/^demo-doctor-\d{2}$/);
      expect(u.email).toMatch(/^dr\.[a-z0-9-]+@demo\.medicare\.test$/);
      expect(u.phone).toMatch(/^017\d{8}$/);
      expect(u.photoUrl).toMatch(/^https:\/\/res\.cloudinary\.com\/.+\/demo-portraits\/dr-[a-z-]+\.jpg$/);
    }
  });

  it("exposes seeded doctors on GET /api/doctors", async () => {
    await seedDepartments(db);
    await seedDemoDoctors(db);

    const res = await request(app).get("/api/doctors");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 12, page: 1, pageSize: 12 });
    expect(res.body.items).toHaveLength(12);

    const items = res.body.items as Array<{
      id: string;
      name: string;
      photoUrl: string | null;
      specialty: string | null;
      departmentName: string | null;
      degrees: string | null;
      experienceYears: number | null;
      consultationFee: number | null;
      reportReviewFee: number | null;
    }>;
    for (const item of items) {
      expect(item.id).toBeTruthy();
      expect(item.name).toBeTruthy();
      expect(item.photoUrl).toBeTruthy();
      expect(item.specialty).toBeTruthy();
      expect(item.departmentName).toBeTruthy();
      expect(item.degrees).toBeTruthy();
      expect(item.experienceYears).toBeGreaterThanOrEqual(3);
      expect(item.consultationFee).toBeGreaterThanOrEqual(500);
      expect(item.reportReviewFee).toBeGreaterThanOrEqual(200);
    }
  });
});
