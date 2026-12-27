import { sql } from "drizzle-orm";
import type { Db } from "../../db/client";
import type { ReqUser } from "../../auth/middleware";

/**
 * Whether `user` may read the file of record `recordId`. One query:
 * - the record must exist (so staff get false for unknown ids),
 * - admin: never (admins work from lists and counts, not clinical files),
 * - staff: hospital reports only (lab reports they upload), never files a patient added themselves,
 * - patient: the record's patient profile belongs to their account,
 * - doctor: the record is attached to a non-cancelled appointment of that doctor.
 */
export async function canReadRecord(db: Db, user: ReqUser, recordId: string): Promise<boolean> {
  const res = await db.execute(sql`
    SELECT (
      (${user.role} = 'staff' AND r.source = 'hospital')
      OR EXISTS (
        SELECT 1 FROM patients p
        WHERE p.id = r.patient_id AND p.account_user_id = ${user.id}::uuid AND ${user.role} = 'patient'
      )
      OR EXISTS (
        SELECT 1 FROM appointment_records ar
        JOIN appointments a ON a.id = ar.appointment_id
        JOIN doctors d ON d.id = a.doctor_id
        WHERE ar.record_id = r.id AND d.user_id = ${user.id}::uuid
          AND a.status <> 'cancelled' AND ${user.role} = 'doctor'
      )
    ) AS allowed
    FROM medical_records r
    WHERE r.id = ${recordId}::uuid`);
  return res.rows[0]?.allowed === true;
}
