import { Router, type RequestHandler } from "express";
import type { AppDeps } from "../../app";
import { authenticate, requireRole } from "../../auth/middleware";
import { adminDoctorsRouter } from "./doctors";
import { adminLabRouter } from "./lab";
import { labTestAdminRouter } from "../lab-orders/manage";
import { adminDashboardRouter } from "./dashboard";
import { adminAuditRouter } from "./audit";
import { adminAppointmentsRouter } from "./appointments";
import { adminAnalyticsRouter } from "./analytics";
import { adminStaffRouter } from "./staff";

export function adminRouter(deps: AppDeps): Router {
  const router = Router();
  const guard: RequestHandler[] = [authenticate(deps), requireRole("admin")];
  router.use(adminDoctorsRouter(deps, guard));
  router.use(adminDashboardRouter(deps, guard));
  router.use(adminAppointmentsRouter(deps, guard));
  router.use(adminAnalyticsRouter(deps, guard));
  router.use(adminAuditRouter(deps, guard));
  router.use(adminStaffRouter(deps, guard));
  const labGuard: RequestHandler[] = [authenticate(deps), requireRole("admin", "staff")];
  router.use(adminLabRouter(deps, labGuard));
  // Lab staff handle orders and reports only; the test catalogue is admin-only.
  router.use(labTestAdminRouter(deps, guard));
  return router;
}
