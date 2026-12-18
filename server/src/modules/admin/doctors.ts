import { Router, type RequestHandler } from "express";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { departments, doctorDocuments, doctors, users } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { parse } from "../../lib/validate";
import { loadDoctorProfile } from "../doctor-self/profile";

const STATUSES = ["draft", "pending", "approved", "rejected", "suspended"] as const;
const DOC_URL_TTL_SECONDS = 300;

const listQuery = z.object({ status: z.enum(STATUSES).optional() });
const rejectSchema = z.object({ reason: z.string().trim().min(5).max(500) }).strict();

type Status = (typeof STATUSES)[number];

export function adminDoctorsRouter(deps: AppDeps, guard: RequestHandler[]): Router {
  const { db, storage } = deps;
  const router = Router();
  const notFound = () => new HttpError(404, "not_found", "Doctor not found");

  function idParam(raw: unknown): string {
    const id = String(raw);
    if (!isUuid(id)) throw notFound();
    return id;
  }

  async function detail(id: string) {
    const profile = await loadDoctorProfile(db, id);
    if (!profile) throw notFound();
    const [row] = await db
      .select({ name: users.name, email: users.email, phone: users.phone, photoUrl: users.photoUrl })
      .from(doctors)
      .innerJoin(users, eq(users.id, doctors.userId))
      .where(eq(doctors.id, id));
    return { ...profile, name: row.name, email: row.email, phone: row.phone, photoUrl: row.photoUrl };
  }

  // One conditional UPDATE so concurrent admin actions cannot double-apply.
  async function transition(id: string, from: Status, set: Partial<typeof doctors.$inferInsert>) {
    const updated = await db
      .update(doctors)
      .set(set)
      .where(and(eq(doctors.id, id), eq(doctors.status, from)))
      .returning({ id: doctors.id });
    if (updated.length === 0) {
      const [exists] = await db.select({ id: doctors.id }).from(doctors).where(eq(doctors.id, id));
      if (!exists) throw notFound();
      throw new HttpError(409, "invalid_transition", `Doctor is not ${from}`);
    }
    return detail(id);
  }

  router.get("/admin/doctors", ...guard, async (req, res) => {
    const { status } = parse(listQuery, req.query);
    const rows = await db
      .select({
        id: doctors.id,
        name: users.name,
        email: users.email,
        specialty: doctors.specialty,
        departmentName: departments.name,
        bmdcRegNo: doctors.bmdcRegNo,
        status: doctors.status,
        submittedAt: doctors.submittedAt,
      })
      .from(doctors)
      .innerJoin(users, eq(users.id, doctors.userId))
      .leftJoin(departments, eq(departments.id, doctors.departmentId))
      .where(status ? eq(doctors.status, status) : undefined)
      .orderBy(sql`${doctors.submittedAt} asc nulls last`, asc(users.name));
    res.json(rows.map((r) => ({ ...r, submittedAt: r.submittedAt?.toISOString() ?? null })));
  });

  router.get("/admin/doctors/:id", ...guard, async (req, res) => {
    res.json(await detail(idParam(req.params.id)));
  });

  router.get("/admin/doctors/:id/documents/:docId/url", ...guard, async (req, res) => {
    const id = idParam(req.params.id);
    const docId = String(req.params.docId);
    const missing = new HttpError(404, "not_found", "Document not found");
    if (!isUuid(docId)) throw missing;
    const [doc] = await db
      .select({ fileKey: doctorDocuments.fileKey })
      .from(doctorDocuments)
      .where(and(eq(doctorDocuments.id, docId), eq(doctorDocuments.doctorId, id)));
    if (!doc) throw missing;
    res.json({ url: storage.signedUrl(doc.fileKey, DOC_URL_TTL_SECONDS), expiresIn: DOC_URL_TTL_SECONDS });
  });

  router.post("/admin/doctors/:id/approve", ...guard, async (req, res) => {
    res.json(await transition(idParam(req.params.id), "pending", { status: "approved", approvedAt: deps.now(), rejectionReason: null }));
  });

  router.post("/admin/doctors/:id/reject", ...guard, async (req, res) => {
    const id = idParam(req.params.id);
    const { reason } = parse(rejectSchema, req.body);
    res.json(await transition(id, "pending", { status: "rejected", rejectionReason: reason }));
  });

  router.post("/admin/doctors/:id/suspend", ...guard, async (req, res) => {
    res.json(await transition(idParam(req.params.id), "approved", { status: "suspended" }));
  });

  router.post("/admin/doctors/:id/reinstate", ...guard, async (req, res) => {
    res.json(await transition(idParam(req.params.id), "suspended", { status: "approved" }));
  });

  return router;
}
