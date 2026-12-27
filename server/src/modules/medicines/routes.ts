import { Router } from "express";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { authenticate, requireRole } from "../../auth/middleware";
import { patients } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { dhakaToday } from "../../lib/time";
import { parse } from "../../lib/validate";
import { medicineHistory } from "./service";

const querySchema = z.object({ patientId: z.string().uuid().optional() });

export function medicinesRouter(deps: AppDeps): Router {
  const { db } = deps;
  const router = Router();

  // The account's medicine history: its own profile by default, or a family member's.
  router.get("/medicines/mine", authenticate(deps), requireRole("patient"), async (req, res) => {
    const { patientId } = parse(querySchema, req.query);
    const [p] = await db
      .select({ id: patients.id, fullName: patients.fullName, relation: patients.relation })
      .from(patients)
      .where(
        and(eq(patients.accountUserId, req.user!.id), patientId ? eq(patients.id, patientId) : eq(patients.relation, "self")),
      );
    if (!p) {
      if (patientId) throw new HttpError(403, "forbidden", "That patient profile is not yours");
      throw new HttpError(409, "profile_required", "Complete your patient profile first");
    }
    res.json({
      patient: { id: p.id, name: p.fullName, relation: p.relation },
      medicines: await medicineHistory(db, p.id, dhakaToday(deps.now())),
    });
  });

  return router;
}
