import express, { type Express } from "express";
import cors from "cors";
import { config } from "./config";
import type { Db } from "./db/client";
import type { TokenVerifier } from "./auth/verify";
import type { FileStorage } from "./storage/storage";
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
import { errorHandler, notFoundHandler } from "./lib/errors";

export type AppDeps = {
  db: Db;
  verifyToken: TokenVerifier;
  storage: FileStorage;
  now: () => Date;
};

export function createApp(deps: AppDeps): Express {
  const app = express();
  app.set("trust proxy", config.TRUST_PROXY);
  app.use(cors({ origin: config.CLIENT_ORIGIN }));
  app.use(express.json());

  const api = express.Router();
  api.get("/health", (_req, res) => {
    res.json({ ok: true });
  });
  api.use(usersRouter(deps));
  api.use(patientsRouter(deps));
  api.use(departmentsRouter(deps));
  api.use(doctorsRouter(deps));
  api.use(doctorSelfRouter(deps));
  api.use(adminRouter(deps));
  api.use(recordsRouter(deps));
  api.use(appointmentsRouter(deps));
  api.use(labOrdersRouter(deps));
  api.use(siteReviewsRouter(deps));
  // Module routers are mounted here by later tasks.
  app.use("/api", api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
