import { config } from "../config";
import type { RequestHandler } from "express";
import { eq } from "drizzle-orm";
import type { AppDeps } from "../app";
import { users } from "../db/schema";
import { HttpError } from "../lib/errors";

export type Role = (typeof users.$inferSelect)["role"];

export type ReqUser = { id: string; role: Role; email: string; name: string; isActive: boolean };

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** authTime: last sign-in or password re-check, in seconds since the epoch. */
      firebase?: { uid: string; email: string; authTime?: number };
      user?: ReqUser;
    }
  }
}

/** Verifies the bearer token; attaches req.firebase and, if registered, req.user. Applied per router. */
export function authenticate(deps: Pick<AppDeps, "db" | "verifyToken">): RequestHandler {
  return async (req, _res, next) => {
    try {
      const header = req.headers.authorization;
      const match = header ? /^Bearer\s+(.+)$/i.exec(header) : null;
      if (!match) throw new HttpError(401, "unauthenticated", "Missing bearer token");
      let identity: { uid: string; email: string; emailVerified: boolean; authTime?: number };
      try {
        identity = await deps.verifyToken(match[1].trim());
      } catch {
        throw new HttpError(401, "unauthenticated", "Invalid or expired token");
      }
      // Email/password accounts must confirm their inbox first (Google sign-in is verified by Firebase).
      if (config.REQUIRE_EMAIL_VERIFICATION && !identity.emailVerified) {
        throw new HttpError(403, "email_not_verified", "Verify your email address, then sign in again");
      }
      req.firebase = { uid: identity.uid, email: identity.email, authTime: identity.authTime };
      const [row] = await deps.db.select().from(users).where(eq(users.firebaseUid, identity.uid)).limit(1);
      if (row) {
        if (!row.isActive) throw new HttpError(403, "account_disabled", "This account has been disabled");
        req.user = { id: row.id, role: row.role, email: row.email, name: row.name, isActive: row.isActive };
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

export const requireUser: RequestHandler = (req, _res, next) => {
  if (!req.user) return next(new HttpError(404, "not_registered", "Finish registration first"));
  next();
};

export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(new HttpError(404, "not_registered", "Finish registration first"));
    if (!roles.includes(req.user.role)) return next(new HttpError(403, "forbidden", "Not allowed"));
    next();
  };
}
