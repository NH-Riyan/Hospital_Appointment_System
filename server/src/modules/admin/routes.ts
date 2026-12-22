import { Router, type RequestHandler } from "express";
import type { AppDeps } from "../../app";
import { authenticate, requireRole } from "../../auth/middleware";
import { adminDoctorsRouter } from "./doctors";
import { adminLabRouter } from "./lab";
import { adminDashboardRouter } from "./dashboard";
import { adminAuditRouter } from "./audit";
import { adminAppointmentsRouter } from "./appointments";
import { adminStaffRouter } from "./staff";

export function adminRouter(deps: AppDeps): Router {
  const router = Router();
  const guard: RequestHandler[] = [authenticate(deps), requireRole("admin")];
  router.use(adminDoctorsRouter(deps, guard));
  router.use(adminDashboardRouter(deps, guard));
  router.use(adminAppointmentsRouter(deps, guard));
  router.use(adminAuditRouter(deps, guard));
  router.use(adminStaffRouter(deps, guard));
  router.use(adminLabRouter(deps, [authenticate(deps), requireRole("admin", "staff")]));
  return router;
}
