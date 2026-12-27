import request from "supertest";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { auditLogs, siteReviews, users } from "../src/db/schema";
import { auth, makeAdmin, makePatient, resetDb, testDeps } from "./helpers";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

beforeEach(() => resetDb(db));

const post = (uid: string, body: unknown) => request(app).post("/api/site-reviews").set(auth(uid)).send(body as object);

describe("site reviews", () => {
  it("creates (201), lists publicly with author info, newest first", async () => {
    const p = await makePatient(db);
    await db.update(users).set({ photoUrl: "https://img.test/p.png" }).where(eqId(p.user.id));
    const r1 = await post(p.user.firebaseUid, { rating: 5, text: "  Great service  " });
    expect(r1.status).toBe(201);
    expect(r1.body).toMatchObject({ rating: 5, text: "Great service", userName: p.user.name, userPhotoUrl: "https://img.test/p.png" });
    expect(typeof r1.body.id).toBe("string");
    expect(typeof r1.body.createdAt).toBe("string");
    const q = await makePatient(db);
    const r2 = await post(q.user.firebaseUid, { rating: 3, text: "It was okay" });
    expect(r2.body.userPhotoUrl).toBeNull();
    const list = await request(app).get("/api/site-reviews");
    expect(list.status).toBe(200);
    expect(list.body.map((r: { id: string }) => r.id)).toEqual([r2.body.id, r1.body.id]);
    expect(Object.keys(list.body[0]).sort()).toEqual(["createdAt", "id", "rating", "text", "userName", "userPhotoUrl"]);
  });

  it("GET /site-reviews/mine returns only the caller's reviews and requires auth", async () => {
    const p = await makePatient(db);
    const q = await makePatient(db);
    const mine = await post(p.user.firebaseUid, { rating: 5, text: "Mine review" });
    await post(q.user.firebaseUid, { rating: 2, text: "Other review" });
    const res = await request(app).get("/api/site-reviews/mine").set(auth(p.user.firebaseUid));
    expect(res.status).toBe(200);
    expect(res.body.map((r: { id: string }) => r.id)).toEqual([mine.body.id]);
    expect(Object.keys(res.body[0]).sort()).toEqual(["createdAt", "id", "rating", "text", "userName", "userPhotoUrl"]);
    expect((await request(app).get("/api/site-reviews/mine")).status).toBe(401);
  });

  it("returns at most 50", async () => {
    const p = await makePatient(db);
    await db.insert(siteReviews).values(Array.from({ length: 55 }, (_, i) => ({ userId: p.user.id, rating: 4, text: `review ${i}`, createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)) })));
    const list = await request(app).get("/api/site-reviews");
    expect(list.body).toHaveLength(50);
    expect(list.body[0].text).toBe("review 54");
  });

  it("validates body strictly", async () => {
    const p = await makePatient(db);
    const bad = [
      { rating: 0, text: "hello there" },
      { rating: 6, text: "hello there" },
      { rating: 3.5, text: "hello there" },
      { rating: "5", text: "hello there" },
      { rating: 5, text: "hi" },
      { rating: 5, text: "      x " },
      { rating: 5, text: "x".repeat(1001) },
      { rating: 5 },
      { rating: 5, text: "hello there", extra: 1 },
    ];
    for (const b of bad) expect((await post(p.user.firebaseUid, b)).status).toBe(400);
    expect((await post(p.user.firebaseUid, { rating: 1, text: "x".repeat(1000) })).status).toBe(201);
  });

  it("requires a registered active user to post", async () => {
    expect((await request(app).post("/api/site-reviews").send({ rating: 5, text: "hello there" })).status).toBe(401);
    const unregistered = await post(randomUUID(), { rating: 5, text: "hello there" });
    expect(unregistered.status).toBe(404);
    const p = await makePatient(db);
    await db.update(users).set({ isActive: false }).where(eqId(p.user.id));
    expect((await post(p.user.firebaseUid, { rating: 5, text: "hello there" })).status).toBe(403);
  });

  it("delete: other non-admin 403, author 204, admin 204, malformed/unknown 404", async () => {
    const author = await makePatient(db);
    const other = await makePatient(db);
    const { user: adm } = await makeAdmin(db);
    const mk = async () => (await post(author.user.firebaseUid, { rating: 4, text: "nice place" })).body.id as string;
    const del = (uid: string, id: string) => request(app).delete(`/api/site-reviews/${id}`).set(auth(uid));

    const id1 = await mk();
    expect((await del(other.user.firebaseUid, id1)).status).toBe(403);
    expect((await request(app).get("/api/site-reviews")).body).toHaveLength(1);
    expect((await request(app).delete(`/api/site-reviews/${id1}`)).status).toBe(401);
    expect((await del(author.user.firebaseUid, id1)).status).toBe(204);
    const id2 = await mk();
    expect((await del(adm.firebaseUid, id2)).status).toBe(204);
    expect((await request(app).get("/api/site-reviews")).body).toEqual([]);
    const logs = await db.select().from(auditLogs);
    expect(logs).toHaveLength(1); // the author's own delete is not audited
    expect(logs[0]).toMatchObject({ action: "site_review.delete", targetType: "site_review", targetId: id2, actorUserId: adm.id });
    expect((await del(adm.firebaseUid, "nope")).status).toBe(404);
    expect((await del(adm.firebaseUid, randomUUID())).status).toBe(404);
    expect((await del(adm.firebaseUid, id2)).status).toBe(404);
  });
});

const eqId = (id: string) => eq(users.id, id);
