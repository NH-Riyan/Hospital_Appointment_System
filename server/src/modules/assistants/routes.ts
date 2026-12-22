import { Router } from "express";
import { and, asc, count, eq } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { authenticate, requireRole } from "../../auth/middleware";
import { doctorAssistants, doctors, users } from "../../db/schema";
import { recordAudit } from "../../lib/audit";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { dhakaToday, isDateString } from "../../lib/time";
import { parse } from "../../lib/validate";
import {
  checkInVisit,
  returnVisit,
  skipVisit,
  startVisit,
  undoCheckInVisit,
  type VisitRow,
} from "../appointments/visit-actions";
import { MAX_ASSISTANTS, assistantAppointment, assistantDay, assistedDoctors, requireAssisting } from "./service";

const addSchema = z.object({ email: z.string().trim().toLowerCase().email().max(200) }).strict();
const dayQuerySchema = z.object({ date: z.string().refine(isDateString, "date must be YYYY-MM-DD").optional() });

export function assistantsRouter(deps: AppDeps): Router {
  const { db } = deps;
  const router = Router();
  const doctorOnly = [authenticate(deps), requireRole("doctor")];
  const assistantOnly = [authenticate(deps), requireRole("assistant")];

  async function myDoctorId(userId: string) {
    const [doc] = await db.select({ id: doctors.id }).from(doctors).where(eq(doctors.userId, userId));
    if (!doc) throw new HttpError(404, "not_found", "Doctor profile not found");
    return doc.id;
  }

  // ---- Doctor: manage assistants ----

  router.get("/doctor/me/assistants", ...doctorOnly, async (req, res) => {
    const doctorId = await myDoctorId(req.user!.id);
    const rows = await db
      .select({ id: doctorAssistants.id, email: doctorAssistants.email, createdAt: doctorAssistants.createdAt, name: users.name })
      .from(doctorAssistants)
      .leftJoin(users, and(eq(users.email, doctorAssistants.email), eq(users.role, "assistant")))
      .where(eq(doctorAssistants.doctorId, doctorId))
      .orderBy(asc(doctorAssistants.createdAt));
    res.json(rows.map((r) => ({ id: r.id, email: r.email, name: r.name ?? null, registered: r.name != null, createdAt: r.createdAt })));
  });

  router.post("/doctor/me/assistants", ...doctorOnly, async (req, res) => {
    const { email } = parse(addSchema, req.body);
    const doctorId = await myDoctorId(req.user!.id);
    const [account] = await db.select({ role: users.role }).from(users).where(eq(users.email, email));
    if (account && account.role !== "assistant") {
      throw new HttpError(409, "email_in_use", "This email already has a patient, doctor or admin account. Use another email.");
    }
    const row = await db.transaction(async (tx) => {
      await tx.select({ id: doctors.id }).from(doctors).where(eq(doctors.id, doctorId)).for("update");
      const [{ n }] = await tx.select({ n: count() }).from(doctorAssistants).where(eq(doctorAssistants.doctorId, doctorId));
      if (Number(n) >= MAX_ASSISTANTS) {
        throw new HttpError(409, "assistant_limit", `You can add up to ${MAX_ASSISTANTS} assistants`);
      }
      const [inserted] = await tx.insert(doctorAssistants).values({ doctorId, email }).onConflictDoNothing().returning();
      if (!inserted) throw new HttpError(409, "already_added", "This email is already your assistant");
      return inserted;
    });
    await recordAudit(db, req, {
      action: "assistant.add",
      targetType: "doctor",
      targetId: doctorId,
      summary: `Added assistant ${email}`,
      metadata: { email },
    });
    res.status(201).json({ id: row.id, email: row.email, name: null, registered: account?.role === "assistant", createdAt: row.createdAt });
  });

  router.delete("/doctor/me/assistants/:id", ...doctorOnly, async (req, res) => {
    const id = String(req.params.id);
    const doctorId = await myDoctorId(req.user!.id);
    if (!isUuid(id)) throw new HttpError(404, "not_found", "Assistant not found");
    const [removed] = await db
      .delete(doctorAssistants)
      .where(and(eq(doctorAssistants.id, id), eq(doctorAssistants.doctorId, doctorId)))
      .returning({ email: doctorAssistants.email });
    if (!removed) throw new HttpError(404, "not_found", "Assistant not found");
    await recordAudit(db, req, {
      action: "assistant.remove",
      targetType: "doctor",
      targetId: doctorId,
      summary: `Removed assistant ${removed.email}`,
      metadata: { email: removed.email },
    });
    res.status(204).end();
  });

  // ---- Assistant: the doctors' appointment lists ----

  router.get("/assistant/doctors", ...assistantOnly, async (req, res) => {
    res.json(await assistedDoctors(db, req.user!.email));
  });

  router.get("/assistant/doctors/:doctorId/day", ...assistantOnly, async (req, res) => {
    const doctorId = String(req.params.doctorId);
    await requireAssisting(db, req.user!.email, doctorId);
    const q = parse(dayQuerySchema, req.query);
    const date = q.date ?? dhakaToday(deps.now());
    const items = await assistantDay(db, doctorId, date, deps.now());
    const n = (f: (a: (typeof items)[number]) => boolean) => items.filter(f).length;
    res.json({
      date,
      stats: {
        total: n((a) => a.status !== "cancelled"),
        waiting: n((a) => a.status === "booked"),
        checkedIn: n((a) => a.status === "checked_in"),
        completed: n((a) => a.status === "completed"),
        skipped: n((a) => a.status === "no_show"),
        nowServing: items.find((a) => a.status === "in_progress")?.serialNo ?? null,
      },
      items,
    });
  });

  const assistantAction = (
    path: string,
    label: string,
    action: (row: VisitRow) => Promise<void>,
  ) =>
    router.post(`/assistant/appointments/:id/${path}`, ...assistantOnly, async (req, res) => {
      const row = await assistantAppointment(db, req.user!.email, String(req.params.id));
      await action({ id: row.id, doctorId: row.doctorId, date: row.date });
      await recordAudit(db, req, {
        action: `appointment.${path.replace(/-/g, "_")}`,
        targetType: "appointment",
        targetId: row.id,
        summary: `Assistant ${label} serial ${row.serialNo} on ${row.date}`,
        metadata: { doctorId: row.doctorId, serialNo: row.serialNo },
      });
      const [dto] = (await assistantDay(db, row.doctorId, row.date, deps.now())).filter((a) => a.id === row.id);
      res.json(dto);
    });
  assistantAction("check-in", "checked in", (row) => checkInVisit(db, row, deps.now()));
  assistantAction("undo-check-in", "undid the check-in of", (row) => undoCheckInVisit(db, row));
  assistantAction("start", "called in", (row) => startVisit(db, row, deps.now()));
  assistantAction("return", "sent back to waiting", (row) => returnVisit(db, row));
  assistantAction("skip", "skipped", (row) => skipVisit(db, row, deps.now()));

  return router;
}
