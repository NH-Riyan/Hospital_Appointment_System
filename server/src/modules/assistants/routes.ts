import { Router } from "express";
import { and, asc, count, eq, ne } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { authenticate, requireRole } from "../../auth/middleware";
import { AccountExistsError } from "../../auth/verify";
import { doctorAssistants, doctors, users } from "../../db/schema";
import { recordAudit } from "../../lib/audit";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { bdPhone } from "../../lib/phone";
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
import { MAX_ASSISTANTS, MAX_DOCTORS_PER_ASSISTANT, assistantAppointment, assistantDay, assistantItem, assistedDoctors, listDoctorAssistants, requireAssisting } from "./service";

const addSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(200),
    name: z.string().trim().min(2).max(100),
    phone: bdPhone,
  })
  .strict();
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
    res.json(await listDoctorAssistants(db, doctorId));
  });

  router.post("/doctor/me/assistants", ...doctorOnly, async (req, res) => {
    const { email, name, phone } = parse(addSchema, req.body);
    const doctorId = await myDoctorId(req.user!.id);
    const [account] = await db.select({ role: users.role, name: users.name }).from(users).where(eq(users.email, email));
    const inUse = () =>
      new HttpError(409, "email_in_use", "This email already has a patient, doctor or admin account. Use another email.");
    if (account && account.role !== "assistant") throw inUse();
    // Nobody signs up as an assistant: a new email gets its account here, as when the admin adds one.
    const needsAccount = !account;
    if (needsAccount && !deps.accounts) {
      throw new HttpError(503, "accounts_unavailable", "Assistant accounts cannot be created on this server");
    }
    const row = await db.transaction(async (tx) => {
      await tx.select({ id: doctors.id }).from(doctors).where(eq(doctors.id, doctorId)).for("update");
      const [{ n }] = await tx.select({ n: count() }).from(doctorAssistants).where(eq(doctorAssistants.doctorId, doctorId));
      if (Number(n) >= MAX_ASSISTANTS) {
        throw new HttpError(409, "assistant_limit", `You can add up to ${MAX_ASSISTANTS} assistants`);
      }
      const [{ n: doctorsOfEmail }] = await tx
        .select({ n: count() })
        .from(doctorAssistants)
        .where(and(eq(doctorAssistants.email, email), ne(doctorAssistants.doctorId, doctorId)));
      if (Number(doctorsOfEmail) >= MAX_DOCTORS_PER_ASSISTANT) {
        throw new HttpError(
          409,
          "assistant_doctor_limit",
          `This person already assists ${MAX_DOCTORS_PER_ASSISTANT} doctors, the most one assistant can`,
        );
      }
      const [inserted] = await tx.insert(doctorAssistants).values({ doctorId, email, name, phone }).onConflictDoNothing().returning();
      if (!inserted) throw new HttpError(409, "already_added", "This email is already your assistant");
      return inserted;
    });

    // The link is saved first (with its limit checks); the account follows. If the account cannot be
    // made, the link is taken back so nothing is left half done.
    if (needsAccount) {
      const unlink = () => db.delete(doctorAssistants).where(eq(doctorAssistants.id, row.id));
      try {
        const { uid } = await deps.accounts!.createUser({ email, name });
        await db.insert(users).values({ firebaseUid: uid, email, name, phone, role: "assistant" });
      } catch (err: any) {
        await unlink();
        if (err instanceof AccountExistsError || (err?.code ?? err?.cause?.code) === "23505") throw inUse();
        throw err;
      }
    }
    await recordAudit(db, req, {
      action: "assistant.add",
      targetType: "doctor",
      targetId: doctorId,
      summary: `Added assistant ${email}`,
      metadata: { email, name, phone },
    });
    res.status(201).json({
      ...assistantItem({ ...row, accountName: account?.role === "assistant" ? account.name : name }),
      // The client sends the "set your password" email when a new account was made.
      accountCreated: needsAccount,
    });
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
