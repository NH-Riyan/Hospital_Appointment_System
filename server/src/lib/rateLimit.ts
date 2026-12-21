import { ipKeyGenerator, rateLimit, type Options, type RateLimitRequestHandler } from "express-rate-limit";
import { config } from "../config";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

const rateLimitHandler: Options["handler"] = (_req, res) => {
  res.status(429).json({
    error: {
      code: "rate_limited",
      message: "Too many requests. Please wait a moment and try again.",
    },
  });
};

function createLimiter(
  opts: Pick<Options, "windowMs" | "limit"> & Partial<Pick<Options, "skip" | "keyGenerator">>,
): RateLimitRequestHandler {
  return rateLimit({
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: rateLimitHandler,
    ...opts,
  });
}

/**
 * General API rate limiter: 1000 requests per 15 minutes per IP, skipping GET /api/health.
 * Generous on purpose: one admin page fires several queries, and a clinic's
 * staff and patients often share a single public IP.
 */
export function apiLimiter(limit?: number): RateLimitRequestHandler {
  return createLimiter({
    windowMs: FIFTEEN_MINUTES_MS,
    limit: limit ?? ((req) => req.app?.locals?.rateLimits?.api ?? 1000),
    skip: (req) =>
      (req.app?.locals?.rateLimit ?? config.RATE_LIMIT) === false ||
      (req.method === "GET" && (req.path === "/health" || req.path === "/api/health")),
  });
}

/** Registration rate limiter: 10 requests per hour per IP on POST /api/auth/register. */
export function registerLimiter(limit?: number): RateLimitRequestHandler {
  return createLimiter({
    windowMs: ONE_HOUR_MS,
    limit: limit ?? ((req) => req.app?.locals?.rateLimits?.register ?? 10),
    skip: (req) => (req.app?.locals?.rateLimit ?? config.RATE_LIMIT) === false,
  });
}

/** Upload rate limiter: 30 requests per 15 minutes, keyed by user id when signed in or IP otherwise. */
export function uploadLimiter(limit?: number): RateLimitRequestHandler {
  return createLimiter({
    windowMs: FIFTEEN_MINUTES_MS,
    limit: limit ?? ((req) => req.app?.locals?.rateLimits?.upload ?? 30),
    skip: (req) => (req.app?.locals?.rateLimit ?? config.RATE_LIMIT) === false,
    keyGenerator: (req) => (req.user?.id ? `user:${req.user.id}` : ipKeyGenerator(req.ip ?? "")),
  });
}

/** AI check limiter: 60 requests per 15 minutes per signed-in user (the free AI tier has quotas). */
export function aiCheckLimiter(limit?: number): RateLimitRequestHandler {
  return createLimiter({
    windowMs: FIFTEEN_MINUTES_MS,
    limit: limit ?? ((req) => req.app?.locals?.rateLimits?.aiCheck ?? 60),
    skip: (req) => (req.app?.locals?.rateLimit ?? config.RATE_LIMIT) === false,
    keyGenerator: (req) => (req.user?.id ? `user:${req.user.id}` : ipKeyGenerator(req.ip ?? "")),
  });
}
