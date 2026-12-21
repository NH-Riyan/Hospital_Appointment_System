import type { RequestHandler } from "express";
import multer from "multer";
import { HttpError } from "./errors";
import { uploadLimiter } from "./rateLimit";

// 4 MB keeps a whole multipart request under Vercel's 4.5 MB function body limit.
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const ALLOWED_MIME = ["application/pdf", "image/jpeg", "image/png"] as const;

const SIGNATURES: Record<(typeof ALLOWED_MIME)[number], readonly number[]> = {
  "application/pdf": [0x25, 0x50, 0x44, 0x46, 0x2d],
  "image/jpeg": [0xff, 0xd8, 0xff],
  "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
};

function matchesMagicBytes(mimeType: string, buf: Buffer): boolean {
  const sig = SIGNATURES[mimeType as (typeof ALLOWED_MIME)[number]];
  if (!sig || buf.length < sig.length) return false;
  return sig.every((byte, i) => buf[i] === byte);
}

/** Multipart single-file middleware: rate-limits, puts the file on req.file; 400/413/415/429 on problems. */
export function uploadSingle(field = "file"): RequestHandler {
  const limiter = uploadLimiter();
  const m = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
    fileFilter(_req, file, cb) {
      if ((ALLOWED_MIME as readonly string[]).includes(file.mimetype)) return cb(null, true);
      cb(new HttpError(415, "unsupported_type", "Only PDF, JPEG and PNG files are allowed"));
    },
  }).single(field);

  return (req, res, next) => {
    limiter(req, res, (limitErr?: unknown) => {
      if (limitErr) return next(limitErr);
      m(req, res, (err?: unknown) => {
        if (err) {
          if (err instanceof multer.MulterError) {
            if (err.code === "LIMIT_FILE_SIZE") return next(new HttpError(413, "file_too_large", "File exceeds 4 MB"));
            return next(new HttpError(400, "validation_error", err.message));
          }
          return next(err);
        }
        if (!req.file) return next(new HttpError(400, "file_required", "A file is required"));
        if (!matchesMagicBytes(req.file.mimetype, req.file.buffer)) {
          return next(
            new HttpError(
              415,
              "file_content_mismatch",
              "The file content does not match its type. Upload a real PDF, JPEG or PNG.",
            ),
          );
        }
        next();
      });
    });
  };
}
