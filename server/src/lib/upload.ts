import type { RequestHandler } from "express";
import multer from "multer";
import { HttpError } from "./errors";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const ALLOWED_MIME = ["application/pdf", "image/jpeg", "image/png"] as const;

/** Multipart single-file middleware: puts the file on req.file; 400/413/415 on problems. */
export function uploadSingle(field = "file"): RequestHandler {
  const m = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
    fileFilter(_req, file, cb) {
      if ((ALLOWED_MIME as readonly string[]).includes(file.mimetype)) return cb(null, true);
      cb(new HttpError(415, "unsupported_type", "Only PDF, JPEG and PNG files are allowed"));
    },
  }).single(field);

  return (req, res, next) => {
    m(req, res, (err?: unknown) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          if (err.code === "LIMIT_FILE_SIZE") return next(new HttpError(413, "file_too_large", "File exceeds 10 MB"));
          return next(new HttpError(400, "validation_error", err.message));
        }
        return next(err);
      }
      if (!req.file) return next(new HttpError(400, "file_required", "A file is required"));
      next();
    });
  };
}
