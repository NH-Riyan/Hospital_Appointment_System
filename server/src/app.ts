import express, { type Express } from "express";
import cors from "cors";
import helmet from "helmet";
import { config } from "./config";
import type { Db } from "./db/client";
import type { TokenVerifier } from "./auth/verify";
import type { FileStorage } from "./storage/storage";
import { apiLimiter, registerLimiter } from "./lib/rateLimit";
import { usersRouter } from "./modules/users/routes";
import { patientsRouter } from "./modules/patients/routes";
import { departmentsRouter } from "./modules/departments/routes";
import { doctorsRouter } from "./modules/doctors/routes";
import { doctorSelfRouter } from "./modules/doctor-self/routes";
import { adminRouter } from "./modules/admin/routes";
import { recordsRouter } from "./modules/records/routes";
import { labOrdersRouter } from "./modules/lab-orders/routes";
import { appointmentsRouter } from "./modules/appointments/routes";
import { siteReviewsRouter } from "./modules/site-reviews/routes";
import { notificationsRouter } from "./modules/notifications/routes";
import { waitlistRouter } from "./modules/waitlist/routes";
import { symptomsRouter } from "./modules/symptoms/routes";
import { assistantsRouter } from "./modules/assistants/routes";
import { medicinesRouter } from "./modules/medicines/routes";
import { errorHandler, notFoundHandler } from "./lib/errors";
import type { JsonChat } from "./lib/ai";
import type { AccountAdmin } from "./auth/verify";
import { doctorStatsRouter } from "./modules/doctor-self/stats";

export type RateLimits = {
  api?: number;
  register?: number;
  upload?: number;
  aiCheck?: number;
};

export type AppDeps = {
  db: Db;
  verifyToken: TokenVerifier;
  storage: FileStorage;
  now: () => Date;
  rateLimit?: boolean;
  rateLimits?: RateLimits;
  /** OpenAI-compatible JSON chat for the allergy check; null or absent when no AI key is set. */
  aiChat?: JsonChat | null;
  /** Creates sign-in accounts for staff the admin adds; null or absent when not configured. */
  accounts?: AccountAdmin | null;
};

// CLIENT_ORIGIN may list several origins separated by commas (for example the
// live domain and a preview domain). Trailing slashes are ignored.
export function parseOrigins(value: string): string | string[] {
  const list = value
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return list.length === 1 ? list[0] : list;
}

export function createApp(deps: AppDeps): Express {
  const app = express();
  const rateLimitEnabled = deps.rateLimit ?? config.RATE_LIMIT;
  app.locals.rateLimit = rateLimitEnabled;
  app.locals.rateLimits = deps.rateLimits;

  app.disable("x-powered-by");
  app.set("trust proxy", config.TRUST_PROXY);
  app.use(helmet());
  app.use(cors({ origin: parseOrigins(config.CLIENT_ORIGIN) }));
  app.use(express.json());

  const api = express.Router();
  // API responses carry personal and medical data and signed file links:
  // never let a browser or proxy cache them (react-query caches on the client).
  api.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  if (rateLimitEnabled) {
    api.use(apiLimiter(deps.rateLimits?.api));
  }
  api.get("/health", (_req, res) => {
    res.json({ ok: true });
  });
  if (rateLimitEnabled) {
    api.post("/auth/register", registerLimiter(deps.rateLimits?.register));
  }
  api.use(usersRouter(deps));
  api.use(patientsRouter(deps));
  api.use(departmentsRouter(deps));
  api.use(doctorsRouter(deps));
  api.use(doctorSelfRouter(deps));
  api.use(doctorStatsRouter(deps));
  api.use(adminRouter(deps));
  api.use(recordsRouter(deps));
  api.use(appointmentsRouter(deps));
  api.use(labOrdersRouter(deps));
  api.use(siteReviewsRouter(deps));
  api.use(notificationsRouter(deps));
  api.use(waitlistRouter(deps));
  api.use(symptomsRouter(deps));
  api.use(assistantsRouter(deps));
  api.use(medicinesRouter(deps));
  // Module routers are mounted here by later tasks.
  app.use("/api", api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
