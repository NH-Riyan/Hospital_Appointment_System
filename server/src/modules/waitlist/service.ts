import { and, asc, count, eq, gt, inArray, lte, ne, sql } from "drizzle-orm";
import type { Db } from "../../db/client";
import { appointments, doctorLeaves, doctors, patients, users, waitlistEntries } from "../../db/schema";
import { auditDoctorName } from "../../lib/audit";
import { isClosedForToday } from "../doctors/availability";
import { sessionFor } from "../doctors/schedules";
import { notify, visitDateLabel } from "../notifications/notify";

/** How long an offered serial is held for the patient before it moves on. */
export const OFFER_MINUTES = 30;

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type DbOrTx = Db | Tx;

/** Live offers (held seats) per "doctorId|date", for counting seats as taken. */
export async function liveOfferCounts(db: DbOrTx, doctorIds: string[], dates: string[], now: Date) {
  const map = new Map<string, number>();
  if (!doctorIds.length || !dates.length) return map;
  const rows = await db
    .select({ doctorId: waitlistEntries.doctorId, date: waitlistEntries.date, n: count() })
    .from(waitlistEntries)
    .where(
      and(
        inArray(waitlistEntries.doctorId, doctorIds),
        inArray(waitlistEntries.date, dates),
        eq(waitlistEntries.status, "offered"),
        gt(waitlistEntries.offerExpiresAt, now),
      ),
    )
    .groupBy(waitlistEntries.doctorId, waitlistEntries.date);
  for (const r of rows) map.set(`${r.doctorId}|${r.date}`, r.n);
  return map;
}

/** "4:30 PM" in Dhaka for an instant. */
function dhakaClock(at: Date): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Dhaka", hour: "numeric", minute: "2-digit" }).format(at);
}

/**
 * Moves one doctor's day along: offers past their time expire, then each free seat
 * (capacity minus active bookings minus live offers) goes to the oldest waiting entry
 * as an offer held for OFFER_MINUTES, with a notification. A day that can no longer be
 * booked (ended, day off, not a working day) gets no new offers. Locks the doctor row,
 * the same lock bookings take, so seats are never handed out twice.
 */
export async function advanceWaitlist(db: Db, doctorId: string, date: string, now: Date): Promise<void> {
  await db.transaction(async (tx) => {
    const [doctor] = await tx.select({ id: doctors.id, userId: doctors.userId }).from(doctors).where(eq(doctors.id, doctorId)).for("update");
    if (!doctor) return;

    await tx
      .update(waitlistEntries)
      .set({ status: "expired" })
      .where(
        and(
          eq(waitlistEntries.doctorId, doctorId),
          eq(waitlistEntries.date, date),
          eq(waitlistEntries.status, "offered"),
          lte(waitlistEntries.offerExpiresAt, now),
        ),
      );

    const schedule = await sessionFor(tx, doctorId, date);
    if (!schedule || isClosedForToday(date, schedule.endTime, now)) return;
    const [leave] = await tx
      .select({ id: doctorLeaves.id })
      .from(doctorLeaves)
      .where(and(eq(doctorLeaves.doctorId, doctorId), eq(doctorLeaves.date, date)));
    if (leave) return;

    const [{ active }] = await tx
      .select({ active: count() })
      .from(appointments)
      .where(and(eq(appointments.doctorId, doctorId), eq(appointments.date, date), ne(appointments.status, "cancelled")));
    const offers = (await liveOfferCounts(tx, [doctorId], [date], now)).get(`${doctorId}|${date}`) ?? 0;
    const free = schedule.maxPatients - active - offers;
    if (free <= 0) return;

    const next = await tx
      .select({
        id: waitlistEntries.id,
        accountUserId: patients.accountUserId,
        patientId: patients.id,
        patientName: patients.fullName,
      })
      .from(waitlistEntries)
      .innerJoin(patients, eq(patients.id, waitlistEntries.patientId))
      .where(and(eq(waitlistEntries.doctorId, doctorId), eq(waitlistEntries.date, date), eq(waitlistEntries.status, "waiting")))
      .orderBy(asc(waitlistEntries.createdAt), asc(waitlistEntries.id))
      .limit(free);
    if (next.length === 0) return;

    const expiresAt = new Date(now.getTime() + OFFER_MINUTES * 60_000);
    await tx
      .update(waitlistEntries)
      .set({ status: "offered", offeredAt: now, offerExpiresAt: expiresAt })
      .where(inArray(waitlistEntries.id, next.map((n) => n.id)));

    const [doctorUser] = await tx.select({ name: users.name }).from(users).where(eq(users.id, doctor.userId));
    const doctorName = auditDoctorName(doctorUser?.name ?? "the doctor");
    await notify(
      tx,
      next.map((n) => ({
        userId: n.accountUserId,
        kind: "waitlist_offer" as const,
        title: `A serial opened for ${n.patientName}`,
        body: `${doctorName} on ${visitDateLabel(date)}. It is held for you until ${dhakaClock(expiresAt)}, then it goes to the next person.`,
        link: `/makeappointment/${doctorId}?date=${date}&patient=${n.patientId}`,
      })),
    );
  });
}

/** Advances every day where this account has an entry still waiting or offered (for lazy expiry). */
export async function advanceForAccount(db: Db, userId: string, now: Date): Promise<void> {
  const days = await db
    .selectDistinct({ doctorId: waitlistEntries.doctorId, date: waitlistEntries.date })
    .from(waitlistEntries)
    .innerJoin(patients, eq(patients.id, waitlistEntries.patientId))
    .where(and(eq(patients.accountUserId, userId), inArray(waitlistEntries.status, ["waiting", "offered"])));
  for (const d of days) await advanceWaitlist(db, d.doctorId, d.date, now);
}

/** Marks this patient's open entry for the day as booked; call inside the booking transaction. */
export async function closeEntryOnBooking(tx: Tx, p: { patientId: string; doctorId: string; date: string; appointmentId: string }) {
  await tx
    .update(waitlistEntries)
    .set({ status: "booked", appointmentId: p.appointmentId })
    .where(
      and(
        eq(waitlistEntries.patientId, p.patientId),
        eq(waitlistEntries.doctorId, p.doctorId),
        eq(waitlistEntries.date, p.date),
        inArray(waitlistEntries.status, ["waiting", "offered"]),
      ),
    );
}

/** This patient's live offer for the day, if any (it lets them book a seat the others see as taken). */
export async function ownLiveOffer(db: DbOrTx, patientId: string, doctorId: string, date: string, now: Date) {
  const [row] = await db
    .select({ id: waitlistEntries.id })
    .from(waitlistEntries)
    .where(
      and(
        eq(waitlistEntries.patientId, patientId),
        eq(waitlistEntries.doctorId, doctorId),
        eq(waitlistEntries.date, date),
        eq(waitlistEntries.status, "offered"),
        gt(waitlistEntries.offerExpiresAt, now),
      ),
    );
  return row ?? null;
}

export const positionSql = sql<number>`(select count(*) from waitlist_entries as ahead
  where ahead.doctor_id = ${waitlistEntries.doctorId} and ahead.date = ${waitlistEntries.date}
  and ahead.status = 'waiting' and (ahead.created_at, ahead.id) < (${waitlistEntries.createdAt}, ${waitlistEntries.id})) + 1`.mapWith(Number);
