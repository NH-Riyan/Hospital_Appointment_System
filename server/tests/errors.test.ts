import { describe, it, expect, vi } from "vitest";
import express from "express";
import request from "supertest";
import { z } from "zod";
import { errorHandler, HttpError } from "../src/lib/errors";
import { parse } from "../src/lib/validate";

function appThrowing(make: () => unknown) {
  const app = express();
  app.use(express.json({ limit: "10b" }));
  app.get("/boom", () => {
    throw make();
  });
  app.post("/echo", (_req, res) => {
    res.json({ ok: true });
  });
  app.use(errorHandler);
  return app;
}

describe("errorHandler", () => {
  it("maps HttpError", async () => {
    const res = await request(appThrowing(() => new HttpError(403, "forbidden", "no"))).get("/boom");
    expect(res.status).toBe(403);
    expect(res.body.error).toMatchObject({ code: "forbidden", message: "no" });
  });
  it("maps ZodError to 400 validation_error", async () => {
    const res = await request(appThrowing(() => parse(z.object({ a: z.string() }), {}))).get("/boom");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("validation_error");
  });
  it("maps raw pg 23505 to 409 conflict", async () => {
    const res = await request(appThrowing(() => Object.assign(new Error("dup"), { code: "23505" }))).get("/boom");
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("conflict");
  });
  it("maps drizzle-wrapped 23505 (cause) to 409 conflict", async () => {
    const res = await request(
      appThrowing(() => Object.assign(new Error("Failed query"), { cause: { code: "23505" } })),
    ).get("/boom");
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("conflict");
  });
  it("maps unknown errors to 500 internal", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await request(appThrowing(() => new Error("x"))).get("/boom");
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("internal");
  });
  it("maps oversized body to 413", async () => {
    const res = await request(appThrowing(() => 0))
      .post("/echo")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ a: "x".repeat(100) }));
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe("payload_too_large");
  });
  it("maps unsupported charset to 415", async () => {
    const res = await request(appThrowing(() => 0))
      .post("/echo")
      .set("Content-Type", "application/json; charset=iso-8859-1")
      .send("{}");
    expect(res.status).toBe(415);
  });
});
