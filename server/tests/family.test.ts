import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { medicalRecords } from "../src/db/schema";
import { FAMILY_LIMIT } from "../src/modules/patients/routes";
import { auth, makeDoctor, makePatient, pastConsultation, resetDb, testDeps } from "./helpers";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

beforeEach(async () => {
  await resetDb(db);
});

const api = (uid: string) => ({
  list: () => request(app).get("/api/patients/family").set(auth(uid)),
  add: (body: object) => request(app).post("/api/patients/family").set(auth(uid)).send(body),
  edit: (id: string, body: object) => request(app).put(`/api/patients/family/${id}`).set(auth(uid)).send(body),
  remove: (id: string) => request(app).delete(`/api/patients/family/${id}`).set(auth(uid)),
});

describe("family members", () => {
  it("adds members with their own patient code and lists the account holder first", async () => {
    const p = await makePatient(db);
    const me = api(p.user.firebaseUid);
    const r = await me.add({ fullName: "Rahim", relation: "child", dob: "2018-04-02", gender: "male", allergies: "Dust" });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ fullName: "Rahim", relation: "child", dob: "2018-04-02", allergies: "Dust", bloodGroup: null });
    expect(r.body.patientCode).toMatch(/^P-\d{6}$/);
    expect(r.body.patientCode).not.toBe(p.patient.patientCode);
    await me.add({ fullName: "Amena", relation: "mother" });

    const list = await me.list();
    expect(list.body.map((m: { fullName: string; relation: string }) => [m.relation, m.fullName])).toEqual([
      ["self", p.patient.fullName],
      ["child", "Rahim"],
      ["mother", "Amena"],
    ]);
    // Another account sees only its own holder.
    const other = await makePatient(db);
    expect((await api(other.user.firebaseUid).list()).body).toHaveLength(1);
  });

  it("keeps a photo for a member and shows the account photo for the holder", async () => {
    const p = await makePatient(db);
    const me = api(p.user.firebaseUid);
    const photo = "https://i.ibb.co/abc/rahim.jpg";
    const r = await me.add({ fullName: "Rahim", relation: "child", photoUrl: photo });
    expect(r.status).toBe(201);
    expect(r.body.photoUrl).toBe(photo);
    expect((await me.add({ fullName: "X", relation: "child", photoUrl: "http://plain.example/x.jpg" })).status).toBe(400);
    expect((await me.edit(r.body.id, { photoUrl: null })).body.photoUrl).toBeNull();
    await request(app).patch("/api/me").set(auth(p.user.firebaseUid)).send({ photoUrl: "https://i.ibb.co/me.jpg" });
    const list = (await me.list()).body;
    expect(list[0]).toMatchObject({ relation: "self", photoUrl: "https://i.ibb.co/me.jpg" });
    expect(list[1].photoUrl).toBeNull();
    // The holder's own profile route does not take a photo (that is PATCH /me).
    expect((await request(app).put("/api/patients/me").set(auth(p.user.firebaseUid)).send({ photoUrl: photo })).status).toBe(400);
  });

  it("checks what it is given", async () => {
    const p = await makePatient(db);
    const me = api(p.user.firebaseUid);
    for (const body of [
      { relation: "child" },
      { fullName: "X" },
      { fullName: "X", relation: "self" },
      { fullName: "X", relation: "cousin" },
      { fullName: "X", relation: "child", dob: "2099-01-01" },
      { fullName: "X", relation: "child", bloodGroup: "C+" },
      { fullName: "X", relation: "child", accountUserId: p.user.id },
    ]) {
      expect((await me.add(body)).status).toBe(400);
    }
  });

  it(`holds at most ${FAMILY_LIMIT} members`, async () => {
    const p = await makePatient(db);
    const me = api(p.user.firebaseUid);
    for (let i = 0; i < FAMILY_LIMIT; i++) expect((await me.add({ fullName: `M${i}`, relation: "other" })).status).toBe(201);
    const r = await me.add({ fullName: "One more", relation: "other" });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("family_limit");
  });

  it("edits only the account's own members, never the holder through this route", async () => {
    const p = await makePatient(db);
    const me = api(p.user.firebaseUid);
    const { body: kid } = await me.add({ fullName: "Rahim", relation: "child" });
    const r = await me.edit(kid.id, { fullName: "Rahim Uddin", bloodGroup: "O+", relation: "sibling" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ fullName: "Rahim Uddin", bloodGroup: "O+", relation: "sibling" });

    expect((await me.edit(p.patient.id, { fullName: "Nope" })).status).toBe(404);
    expect((await me.edit("not-a-uuid", { fullName: "Nope" })).status).toBe(404);
    const stranger = await makePatient(db);
    expect((await api(stranger.user.firebaseUid).edit(kid.id, { fullName: "Mine" })).status).toBe(404);
    expect((await me.edit(kid.id, { relation: "self" })).status).toBe(400);
  });

  it("removes a member only while they have no history", async () => {
    const p = await makePatient(db);
    const me = api(p.user.firebaseUid);
    const { body: fresh } = await me.add({ fullName: "Fresh", relation: "spouse" });
    expect((await me.remove(fresh.id)).status).toBe(204);
    expect((await me.list()).body).toHaveLength(1);

    const { body: seen } = await me.add({ fullName: "Seen", relation: "father" });
    const d = await makeDoctor(db);
    await pastConsultation(db, { patientId: seen.id, doctorId: d.doctor.id, userId: p.user.id });
    let r = await me.remove(seen.id);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("member_has_history");

    const { body: filed } = await me.add({ fullName: "Filed", relation: "mother" });
    await db.insert(medicalRecords).values({
      patientId: filed.id,
      category: "other",
      title: "Old scan",
      fileKey: "k/2",
      mimeType: "application/pdf",
      sizeBytes: 10,
      source: "patient",
      uploadedByUserId: p.user.id,
    });
    r = await me.remove(filed.id);
    expect(r.body.error.code).toBe("member_has_history");

    // The holder and other accounts' members cannot be removed here.
    expect((await me.remove(p.patient.id)).status).toBe(404);
    const stranger = await makePatient(db);
    expect((await api(stranger.user.firebaseUid).remove(seen.id)).status).toBe(404);
  });

  it("is for patient accounts only", async () => {
    const d = await makeDoctor(db);
    expect((await api(d.user.firebaseUid).list()).status).toBe(403);
    expect((await api(d.user.firebaseUid).add({ fullName: "X", relation: "child" })).status).toBe(403);
  });
});
