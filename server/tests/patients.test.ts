import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { auth, makeDoctor, makePatient, resetDb, testDeps } from "./helpers";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

describe("patient profile", () => {
  beforeEach(() => resetDb(db));

  async function setup() {
    const { user, patient } = await makePatient(db, "pat1");
    return { user, patient, h: auth("pat1") };
  }

  it("GET returns the self profile with nulls for empty fields", async () => {
    const { patient, h } = await setup();
    const res = await request(app).get("/api/patients/me").set(h);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: patient.id,
      patientCode: "P-000001",
      relation: "self",
      fullName: patient.fullName,
      dob: null,
      gender: null,
      bloodGroup: null,
      phone: null,
      emergencyContactName: null,
      emergencyContactPhone: null,
      medicalHistory: null,
      allergies: null,
      address: null,
    });
  });

  it("PUT updates and persists", async () => {
    const { h } = await setup();
    const res = await request(app).put("/api/patients/me").set(h).send({ bloodGroup: "O+", allergies: "Penicillin" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ bloodGroup: "O+", allergies: "Penicillin" });
    const again = await request(app).get("/api/patients/me").set(h);
    expect(again.body).toMatchObject({ bloodGroup: "O+", allergies: "Penicillin" });
  });

  it("PUT fullName updates users.name in the same transaction so GET /me shows the new name", async () => {
    const { h } = await setup();
    const res = await request(app).put("/api/patients/me").set(h).send({ fullName: "  Ayesha Rahman  " });
    expect(res.status).toBe(200);
    expect(res.body.fullName).toBe("Ayesha Rahman");
    const me = await request(app).get("/api/me").set(h);
    expect(me.status).toBe(200);
    expect(me.body.name).toBe("Ayesha Rahman");
  });

  it("PUT updates every field and clears nullable ones", async () => {
    const { h } = await setup();
    const full = {
      fullName: "Rahim Uddin",
      dob: "1990-05-01",
      gender: "male",
      bloodGroup: "AB-",
      phone: "01700000000",
      emergencyContactName: "Karim",
      emergencyContactPhone: "01800000000",
      medicalHistory: "Asthma",
      allergies: "Dust",
      address: "House 12, Road 5, Dhanmondi, Dhaka",
    };
    const res = await request(app).put("/api/patients/me").set(h).send(full);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject(full);
    const cleared = await request(app).put("/api/patients/me").set(h).send({ allergies: null, dob: null, gender: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body).toMatchObject({ allergies: null, dob: null, gender: null, fullName: "Rahim Uddin" });
  });

  it("stores phones as 11 digits and treats a blank phone as none", async () => {
    const { h } = await setup();
    const res = await request(app).put("/api/patients/me").set(h).send({ phone: " 01712-345 678 ", emergencyContactPhone: "01812345678" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ phone: "01712345678", emergencyContactPhone: "01812345678" });
    const blank = await request(app).put("/api/patients/me").set(h).send({ phone: "  ", emergencyContactPhone: "" });
    expect(blank.status).toBe(200);
    expect(blank.body).toMatchObject({ phone: null, emergencyContactPhone: null });
  });

  it("empty body returns the unchanged profile", async () => {
    const { patient, h } = await setup();
    const res = await request(app).put("/api/patients/me").set(h).send({});
    expect(res.status).toBe(200);
    expect(res.body.fullName).toBe(patient.fullName);
  });

  it("rejects an invalid blood group", async () => {
    const { h } = await setup();
    const res = await request(app).put("/api/patients/me").set(h).send({ bloodGroup: "Z" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("validation_error");
  });

  it("rejects a future dob (Dhaka date) and accepts today", async () => {
    const { h } = await setup();
    const bad = await request(app).put("/api/patients/me").set(h).send({ dob: "2026-12-19" });
    expect(bad.status).toBe(400);
    const ok = await request(app).put("/api/patients/me").set(h).send({ dob: "2026-12-18" });
    expect(ok.status).toBe(200);
  });

  it("rejects malformed or impossible dates", async () => {
    const { h } = await setup();
    for (const dob of ["18-12-1990", "1990-02-30", "abc"]) {
      expect((await request(app).put("/api/patients/me").set(h).send({ dob })).status).toBe(400);
    }
  });

  it("rejects id, patientCode and unknown keys", async () => {
    const { h } = await setup();
    for (const body of [{ id: "x" }, { patientCode: "P-999999" }, { foo: 1 }]) {
      const res = await request(app).put("/api/patients/me").set(h).send(body);
      expect(res.status).toBe(400);
    }
  });

  it("validates fullName, gender and length limits", async () => {
    const { h } = await setup();
    const bad = [
      { fullName: "" },
      { fullName: null },
      { fullName: "x".repeat(121) },
      { gender: "robot" },
      { phone: "1".repeat(21) },
      { emergencyContactPhone: "1".repeat(21) },
      { phone: "0170000000" },
      { phone: "+8801700000000" },
      { emergencyContactPhone: "abc" },
      { emergencyContactPhone: "11700000000" },
      { emergencyContactName: "x".repeat(121) },
      { medicalHistory: "x".repeat(2001) },
      { allergies: "x".repeat(2001) },
      { address: "x".repeat(301) },
    ];
    for (const body of bad) {
      expect((await request(app).put("/api/patients/me").set(h).send(body)).status).toBe(400);
    }
  });

  it("returns 403 for a doctor and 401 without a token", async () => {
    const { user } = await makeDoctor(db);
    const h = auth(user.firebaseUid);
    expect((await request(app).get("/api/patients/me").set(h)).status).toBe(403);
    expect((await request(app).put("/api/patients/me").set(h).send({})).status).toBe(403);
    expect((await request(app).get("/api/patients/me")).status).toBe(401);
  });
});
