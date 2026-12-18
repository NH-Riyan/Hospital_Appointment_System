import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new HttpError(404, "not_found", "Route not found"));
};

function body(code: string, message: string, details?: unknown) {
  return { error: { code, message, ...(details !== undefined ? { details } : {}) } };
}

type LooseError = {
  status?: number;
  statusCode?: number;
  type?: string;
  code?: string;
  cause?: { code?: string };
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json(body(err.code, err.message, err.details));
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json(body("validation_error", "Invalid request", err.issues));
    return;
  }
  const e: LooseError | null = err && typeof err === "object" ? (err as LooseError) : null;
  if (e) {
    // body-parser errors (http-errors): carry a 4xx status and a `type`
    if (e.type === "entity.parse.failed") {
      res.status(400).json(body("validation_error", "Malformed JSON body"));
      return;
    }
    if (e.type === "entity.too.large") {
      res.status(413).json(body("payload_too_large", "Request body too large"));
      return;
    }
    if (e.type === "charset.unsupported" || e.type === "encoding.unsupported") {
      res.status(415).json(body("unsupported_media_type", "Unsupported charset or encoding"));
      return;
    }
    const st = e.status ?? e.statusCode;
    if (e.type && typeof st === "number" && st >= 400 && st < 500) {
      res.status(st).json(body("bad_request", "Bad request"));
      return;
    }
    // pg unique violation, raw or wrapped by drizzle's DrizzleQueryError (pg error on .cause)
    if (e.code === "23505" || e.cause?.code === "23505") {
      res.status(409).json(body("conflict", "Resource already exists"));
      return;
    }
  }
  console.error(err);
  res.status(500).json(body("internal", "Internal server error"));
};
