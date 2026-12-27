/**
 * Books demo patients with one doctor on one day, to see how a long list behaves for the doctor and the assistant.
 *
 *   npx tsx scripts/seed-demo-appointments.ts                     15 patients with Dr. Nusrat Jahan, today (Dhaka)
 *   npx tsx scripts/seed-demo-appointments.ts --count 20 --date 2026-12-29 --doctor "Nusrat Jahan"
 *   npx tsx scripts/seed-demo-appointments.ts --remove            delete every demo patient's appointments with that doctor on that day
 *
 * Demo patients are accounts with firebase uid demo-patient-NN and email demo-patient-NN@demo.medicare.test.
 * Nobody can sign in as them. Running it twice does not book anyone twice.
 */
import { and, eq, ilike, inArray, like, sql } from "drizzle-orm";
import { requireConfig } from "../src/config";
import { createDb } from "../src/db/client";
import { appointments, doctorSchedules, doctors, patients, users } from "../src/db/schema";
import { dhakaToday, weekdayOf } from "../src/lib/time";

const PEOPLE: Array<[string, "male" | "female", string]> = [
  ["Ayesha Siddiqua", "female", "1992-04-11"],
  ["Rumana Akter", "female", "1988-09-23"],
  ["Farzana Haque", "female", "1995-01-07"],
  ["Tahmina Begum", "female", "1979-06-30"],
  ["Shirin Sultana", "female", "1990-12-02"],
  ["Nasrin Parvin", "female", "1985-03-18"],
  ["Mim Rahman", "female", "1999-08-14"],
  ["Sadia Islam", "female", "1997-05-26"],
  ["Jannatul Ferdous", "female", "1993-10-09"],
  ["Rokeya Khatun", "female", "1972-02-21"],
  ["Lamia Chowdhury", "female", "2001-07-03"],
  ["Sumaiya Kabir", "female", "1994-11-15"],
  ["Habiba Yasmin", "female", "1987-04-29"],
  ["Tania Sultana", "female", "1991-09-01"],
  ["Mahmuda Khanam", "female", "1983-12-24"],
  ["Nusaiba Hossain", "female", "1998-03-12"],
  ["Shathi Das", "female", "1996-06-19"],
  ["Rehana Parveen", "female", "1976-01-28"],
  ["Afroza Nahar", "female", "1989-08-08"],
  ["Popy Akhter", "female", "2000-10-17"],
];

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const remove = process.argv.includes("--remove");
  const count = Math.min(Number(arg("count") ?? 15), PEOPLE.length);
  const date = arg("date") ?? dhakaToday(new Date());
  const doctorName = arg("doctor") ?? "Nusrat Jahan";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`--date must be YYYY-MM-DD, got ${date}`);
  if (!Number.isInteger(count) || count < 1) throw new Error("--count must be 1 to 20");

  const { db, pool } = createDb(requireConfig("DATABASE_URL"));
  try {
    const matches = await db
      .select({ id: doctors.id, name: users.name, consultationFee: doctors.consultationFee })
      .from(doctors)
      .innerJoin(users, eq(users.id, doctors.userId))
      .where(ilike(users.name, `%${doctorName}%`));
    // An exact name wins over partial matches ("Nusrat Jahan" over "Dr. Nusrat Jahan").
    const exact = matches.filter((d) => d.name.trim().toLowerCase() === doctorName.trim().toLowerCase());
    const found = exact.length === 1 ? exact : matches;
    if (found.length !== 1) {
      throw new Error(`Expected one doctor named like "${doctorName}", found ${found.length}: ${found.map((d) => d.name).join(", ")}`);
    }
    const doctor = found[0];

    const demoPatientIds = async () =>
      (
        await db
          .select({ id: patients.id })
          .from(patients)
          .innerJoin(users, eq(users.id, patients.accountUserId))
          .where(like(users.firebaseUid, "demo-patient-%"))
      ).map((r) => r.id);

    if (remove) {
      const ids = await demoPatientIds();
      const gone = ids.length
        ? await db
            .delete(appointments)
            .where(and(eq(appointments.doctorId, doctor.id), eq(appointments.date, date), inArray(appointments.patientId, ids)))
            .returning({ id: appointments.id })
        : [];
      console.log(`Removed ${gone.length} demo appointment(s) with ${doctor.name} on ${date}.`);
      return;
    }

    const [schedule] = await db
      .select()
      .from(doctorSchedules)
      .where(and(eq(doctorSchedules.doctorId, doctor.id), eq(doctorSchedules.weekday, weekdayOf(date))));
    if (!schedule) throw new Error(`${doctor.name} does not work on ${date}. Pick a day from their schedule with --date.`);
    if (doctor.consultationFee == null) throw new Error(`${doctor.name} has no consultation fee set.`);

    let booked = 0;
    await db.transaction(async (tx) => {
      for (let i = 0; i < count; i++) {
        const n = String(i + 1).padStart(2, "0");
        const [fullName, gender, dob] = PEOPLE[i];
        const phone = `0181${String(5550000 + i + 1).padStart(7, "0")}`;
        await tx
          .insert(users)
          .values({ firebaseUid: `demo-patient-${n}`, email: `demo-patient-${n}@demo.medicare.test`, role: "patient", name: fullName, phone })
          .onConflictDoNothing();
        const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.firebaseUid, `demo-patient-${n}`));
        await tx.insert(patients).values({ accountUserId: user.id, relation: "self", fullName, gender, dob, phone }).onConflictDoNothing();
        const [patient] = await tx
          .select({ id: patients.id })
          .from(patients)
          .where(and(eq(patients.accountUserId, user.id), eq(patients.relation, "self")));

        const [already] = await tx
          .select({ id: appointments.id })
          .from(appointments)
          .where(
            and(
              eq(appointments.patientId, patient.id),
              eq(appointments.doctorId, doctor.id),
              eq(appointments.date, date),
              sql`${appointments.status} <> 'cancelled'`,
            ),
          );
        if (already) continue;

        const [{ maxSerial }] = await tx
          .select({ maxSerial: sql<number>`coalesce(max(${appointments.serialNo}), 0)`.mapWith(Number) })
          .from(appointments)
          .where(and(eq(appointments.doctorId, doctor.id), eq(appointments.date, date)));
        await tx.insert(appointments).values({
          patientId: patient.id,
          doctorId: doctor.id,
          bookedByUserId: user.id,
          date,
          serialNo: maxSerial + 1,
          type: "consultation",
          fee: doctor.consultationFee!,
        });
        booked++;
      }
    });

    const [{ total }] = await db
      .select({ total: sql<number>`count(*) filter (where ${appointments.status} <> 'cancelled')`.mapWith(Number) })
      .from(appointments)
      .where(and(eq(appointments.doctorId, doctor.id), eq(appointments.date, date)));
    console.log(`Booked ${booked} demo patient(s) with ${doctor.name} on ${date}. Active appointments that day: ${total} of ${schedule.maxPatients}.`);
    if (total > schedule.maxPatients) console.log("Note: that is more than the day's limit; demo bookings skip the limit check.");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
