import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../src/app";

const deps = {
  db: {},
  verifyToken: async () => ({ uid: "u", email: null }),
  storage: {},
  now: () => new Date("2026-12-18T00:00:00Z"),
} as unknown as AppDeps;

describe("scaffold", () => {
  const app = createApp(deps);

  it("GET /api/health returns ok", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it("unknown route returns 404 not_found", async () => {
    const res = await request(app).get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("not_found");
  });

  it("malformed JSON returns 400 validation_error", async () => {
    const res = await request(app).post("/api/health").set("Content-Type", "application/json").send("{bad");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("validation_error");
  });
});
