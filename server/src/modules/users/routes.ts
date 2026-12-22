import { Router } from "express";
import { and, eq, or } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { authenticate, requireUser } from "../../auth/middleware";
import type { Db } from "../../db/client";
import { doctorAssistants, doctors, patients, users } from "../../db/schema";
import { assistedDoctors } from "../assistants/service";
import { HttpError } from "../../lib/errors";
import { parse } from "../../lib/validate";

// https only: it is rendered as <img src>.
const photoUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .url()
  .refine((u) => u.startsWith("https://"), "photoUrl must be an https URL");

const registerSchema = z.object({
  role: z.enum(["patient", "doctor", "assistant"]),
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(20).optional(),
  photoUrl: photoUrlSchema.optional(),
});

async function buildMe(db: Db, user: { id: string; role: string; name: string; email: string; photoUrl: string | null }) {
  const me: Record<string, unknown> = {
    id: user.id,
    role: user.role,
    name: user.name,
    email: user.email,
    photoUrl: user.photoUrl ?? null,
  };
  if (user.role === "patient") {
    const [row] = await db
      .select({ id: patients.id, code: patients.patientCode })
      .from(patients)
      .where(and(eq(patients.accountUserId, user.id), eq(patients.relation, "self")));
    if (row) {
      me.patientId = row.id;
      me.patientCode = row.code;
    }
  } else if (user.role === "doctor") {
    const [d] = await db.select({ id: doctors.id, status: doctors.status }).from(doctors).where(eq(doctors.userId, user.id));
    if (d) {
      me.doctorId = d.id;
      me.doctorStatus = d.status;
    }
  } else if (user.role === "assistant") {
    me.assistantFor = await assistedDoctors(db, user.email);
  }
  return me;
}

export function usersRouter(deps: AppDeps): Router {
  const { db } = deps;
  const router = Router();
  const authn = authenticate(deps);

  router.post("/auth/register", authn, async (req, res) => {
    const body = parse(registerSchema, req.body);
    const firebase = req.firebase!;
    const exists = () => new HttpError(409, "already_registered", "This account is already registered");

    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(or(eq(users.firebaseUid, firebase.uid), eq(users.email, firebase.email)))
      .limit(1);
    if (existing) throw exists();
    // An assistant account is only for an email a doctor has added as their assistant.
    if (body.role === "assistant") {
      const [invite] = await db
        .select({ id: doctorAssistants.id })
        .from(doctorAssistants)
        .where(eq(doctorAssistants.email, firebase.email.toLowerCase()))
        .limit(1);
      if (!invite) throw new HttpError(403, "not_invited", "No doctor has added this email as an assistant yet");
    }

    let created;
    try {
      created = await db.transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({
            firebaseUid: firebase.uid,
            email: firebase.email,
            role: body.role,
            name: body.name,
            phone: body.phone ?? null,
            photoUrl: body.photoUrl ?? null,
          })
          .returning();
        if (body.role === "patient") {
          await tx.insert(patients).values({ accountUserId: user.id, relation: "self", fullName: body.name, phone: body.phone ?? null });
        } else if (body.role === "doctor") {
          await tx.insert(doctors).values({ userId: user.id });
        }
        return user;
      });
    } catch (e: any) {
      if ((e?.code ?? e?.cause?.code) === "23505") throw exists();
      throw e;
    }
    res.status(201).json(await buildMe(db, created));
  });

  // Update the signed-in user's profile photo (any role). null removes it. https only: it is rendered as <img src>.
  const photoSchema = z.object({ photoUrl: photoUrlSchema.nullable() }).strict();

  router.patch("/me", authn, requireUser, async (req, res) => {
    const body = parse(photoSchema, req.body ?? {});
    const [user] = await db.update(users).set({ photoUrl: body.photoUrl }).where(eq(users.id, req.user!.id)).returning();
    res.json(await buildMe(db, user));
  });

  router.get("/me", authn, requireUser, async (req, res) => {
    const [user] = await db.select().from(users).where(eq(users.id, req.user!.id));
    res.json(await buildMe(db, user));
  });

  return router;
}
