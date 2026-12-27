import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("role", ["patient", "doctor", "admin", "staff", "assistant"]);
export const doctorStatusEnum = pgEnum("doctor_status", ["draft", "pending", "approved", "rejected", "suspended"]);
export const apptTypeEnum = pgEnum("appt_type", ["consultation", "report_review"]);
export const apptStatusEnum = pgEnum("appt_status", [
  "booked",
  "checked_in",
  "in_progress",
  "completed",
  "cancelled",
  "no_show",
]);
export const recordCategoryEnum = pgEnum("record_category", [
  "blood_test",
  "xray",
  "mri",
  "ct_scan",
  "prescription",
  "other",
]);
export const recordSourceEnum = pgEnum("record_source", ["patient", "hospital"]);
export const labStatusEnum = pgEnum("lab_status", ["pending", "paid", "completed", "cancelled"]);
export const relationEnum = pgEnum("relation", ["self", "father", "mother", "child", "spouse", "sibling", "other"]);

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: id(),
  firebaseUid: text("firebase_uid").notNull().unique(),
  email: text("email").notNull().unique(),
  role: roleEnum("role").notNull(),
  name: text("name").notNull(),
  phone: text("phone"),
  photoUrl: text("photo_url"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
});

export const patients = pgTable(
  "patients",
  {
    id: id(),
    accountUserId: uuid("account_user_id")
      .notNull()
      .references(() => users.id),
    relation: relationEnum("relation").notNull().default("self"),
    fullName: text("full_name").notNull(),
    dob: date("dob"),
    gender: text("gender"),
    bloodGroup: text("blood_group"),
    phone: text("phone"),
    emergencyContactName: text("emergency_contact_name"),
    emergencyContactPhone: text("emergency_contact_phone"),
    medicalHistory: text("medical_history"),
    allergies: text("allergies"),
    address: text("address"),
    /** Family members only; the account holder's photo lives on users.photo_url. */
    photoUrl: text("photo_url"),
    patientCode: text("patient_code")
      .notNull()
      .unique()
      .default(sql`'P-' || lpad(nextval('patient_code_seq')::text, 6, '0')`),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("patients_one_self_per_account").on(t.accountUserId).where(sql`${t.relation} = 'self'`),
    check(
      "patients_blood_group_check",
      sql`${t.bloodGroup} IS NULL OR ${t.bloodGroup} IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')`,
    ),
  ],
);

export const departments = pgTable("departments", {
  id: id(),
  name: text("name").notNull().unique(),
  slug: text("slug").notNull().unique(),
  createdAt: createdAt(),
});

export type DoctorPendingChanges = {
  departmentId?: string;
  specialty?: string;
  degrees?: string;
  bmdcRegNo?: string;
  experienceYears?: number;
  consultationFee?: number;
  reportReviewFee?: number;
  bio?: string;
  // Booking settings wait for review too; while anything waits, patients cannot book.
  bookingDays?: number;
  schedules?: ScheduleSpec[];
};

export const doctors = pgTable(
  "doctors",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id),
    departmentId: uuid("department_id").references(() => departments.id),
    specialty: text("specialty"),
    degrees: text("degrees"),
    bmdcRegNo: text("bmdc_reg_no").unique(),
    experienceYears: integer("experience_years"),
    consultationFee: integer("consultation_fee"),
    reportReviewFee: integer("report_review_fee"),
    bio: text("bio"),
    status: doctorStatusEnum("status").notNull().default("draft"),
    rejectionReason: text("rejection_reason"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    pendingChanges: jsonb("pending_changes").$type<DoctorPendingChanges>(),
    pendingChangesAt: timestamp("pending_changes_at", { withTimezone: true }),
    changesReviewNote: text("changes_review_note"),
    /** How many dates ahead, today included, patients may book (1-7). */
    bookingDays: smallint("booking_days").notNull().default(7),
    createdAt: createdAt(),
  },
  (t) => [
    check("doctors_review_fee_check", sql`${t.reportReviewFee} <= ${t.consultationFee}`),
    check("doctors_booking_days_check", sql`${t.bookingDays} between 1 and 7`),
  ],
);

export const doctorSchedules = pgTable(
  "doctor_schedules",
  {
    id: id(),
    doctorId: uuid("doctor_id")
      .notNull()
      .references(() => doctors.id, { onDelete: "cascade" }),
    weekday: smallint("weekday").notNull(),
    startTime: time("start_time").notNull(),
    endTime: time("end_time").notNull(),
    maxPatients: integer("max_patients").notNull(),
    avgMinutes: integer("avg_minutes").notNull().default(10),
    createdAt: createdAt(),
  },
  (t) => [
    unique("doctor_schedules_doctor_weekday_unique").on(t.doctorId, t.weekday),
    check("doctor_schedules_weekday_check", sql`${t.weekday} BETWEEN 0 AND 6`),
    check("doctor_schedules_max_patients_check", sql`${t.maxPatients} > 0`),
    check("doctor_schedules_avg_minutes_check", sql`${t.avgMinutes} > 0`),
    check("doctor_schedules_time_check", sql`${t.endTime} > ${t.startTime}`),
  ],
);

export const doctorDocuments = pgTable("doctor_documents", {
  id: id(),
  doctorId: uuid("doctor_id")
    .notNull()
    .references(() => doctors.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  fileKey: text("file_key").notNull(),
  mimeType: text("mime_type").notNull(),
  createdAt: createdAt(),
});

export type ScheduleSpec = {
  weekday: number;
  startTime: string;
  endTime: string;
  maxPatients: number;
  avgMinutes: number;
};

/**
 * A weekly schedule saved while patients were already booked under the old one. It takes
 * over from effective_from (the first date after the booking window at the time of saving).
 */
export const doctorScheduleChanges = pgTable("doctor_schedule_changes", {
  doctorId: uuid("doctor_id")
    .primaryKey()
    .references(() => doctors.id, { onDelete: "cascade" }),
  effectiveFrom: date("effective_from").notNull(),
  schedules: jsonb("schedules").$type<ScheduleSpec[]>().notNull(),
  createdAt: createdAt(),
});

export const doctorLeaves = pgTable(
  "doctor_leaves",
  {
    id: id(),
    doctorId: uuid("doctor_id")
      .notNull()
      .references(() => doctors.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    reason: text("reason"),
    /** Taken inside the booking window, so booked patients had to be cancelled at short notice. */
    emergency: boolean("emergency").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [unique("doctor_leaves_doctor_date_unique").on(t.doctorId, t.date)],
);

export const appointments = pgTable(
  "appointments",
  {
    id: id(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id),
    doctorId: uuid("doctor_id")
      .notNull()
      .references(() => doctors.id),
    bookedByUserId: uuid("booked_by_user_id")
      .notNull()
      .references(() => users.id),
    date: date("date").notNull(),
    serialNo: integer("serial_no").notNull(),
    type: apptTypeEnum("type").notNull(),
    fee: integer("fee").notNull(),
    notes: text("notes"),
    status: apptStatusEnum("status").notNull().default("booked"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledByUserId: uuid("cancelled_by_user_id").references(() => users.id),
    cancelReason: text("cancel_reason"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    /** When the doctor's assistant (or the doctor) marked the patient as arrived. */
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("appointments_doctor_date_serial_unique").on(t.doctorId, t.date, t.serialNo),
    uniqueIndex("appointments_active_patient_doctor_date")
      .on(t.patientId, t.doctorId, t.date)
      .where(sql`${t.status} <> 'cancelled'`),
    index("appointments_doctor_date_idx").on(t.doctorId, t.date),
  ],
);

export const waitlistStatusEnum = pgEnum("waitlist_status", ["waiting", "offered", "booked", "expired", "cancelled"]);

/**
 * A patient waiting for a serial on a full day. When a serial frees up, the oldest
 * waiting entry gets an offer that holds the seat until offer_expires_at.
 */
export const waitlistEntries = pgTable(
  "waitlist_entries",
  {
    id: id(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id),
    doctorId: uuid("doctor_id")
      .notNull()
      .references(() => doctors.id, { onDelete: "cascade" }),
    joinedByUserId: uuid("joined_by_user_id")
      .notNull()
      .references(() => users.id),
    date: date("date").notNull(),
    status: waitlistStatusEnum("status").notNull().default("waiting"),
    offeredAt: timestamp("offered_at", { withTimezone: true }),
    offerExpiresAt: timestamp("offer_expires_at", { withTimezone: true }),
    appointmentId: uuid("appointment_id").references(() => appointments.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("waitlist_active_patient_doctor_date")
      .on(t.patientId, t.doctorId, t.date)
      .where(sql`${t.status} in ('waiting', 'offered')`),
    index("waitlist_doctor_date_idx").on(t.doctorId, t.date),
  ],
);

export type PrescriptionMedicine = {
  name: string;
  /** e.g. "500 mg" */
  dose: string | null;
  /** Bangladesh style morning+noon+night, e.g. "1+0+1" */
  frequency: string;
  /** e.g. "7 days", "Continue" */
  duration: string | null;
  /** e.g. "After meal" */
  instructions: string | null;
};

/** One prescription per visit, written by the visit's doctor. */
export const prescriptions = pgTable("prescriptions", {
  appointmentId: uuid("appointment_id")
    .primaryKey()
    .references(() => appointments.id, { onDelete: "cascade" }),
  diagnosis: text("diagnosis"),
  medicines: jsonb("medicines").$type<PrescriptionMedicine[]>().notNull(),
  tests: jsonb("tests").$type<string[]>().notNull(),
  advice: text("advice"),
  followUpDate: date("follow_up_date"),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A patient's rating of one completed visit. Hidden from everyone once an admin removes it. */
export const doctorReviews = pgTable(
  "doctor_reviews",
  {
    appointmentId: uuid("appointment_id")
      .primaryKey()
      .references(() => appointments.id, { onDelete: "cascade" }),
    doctorId: uuid("doctor_id")
      .notNull()
      .references(() => doctors.id, { onDelete: "cascade" }),
    rating: smallint("rating").notNull(),
    comment: text("comment"),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("doctor_reviews_rating_check", sql`${t.rating} BETWEEN 1 AND 5`),
    index("doctor_reviews_doctor_idx").on(t.doctorId, t.createdAt),
  ],
);

export const notificationKindEnum = pgEnum("notification_kind", [
  "appointment_cancelled",
  "prescription_added",
  "lab_report_ready",
  "lab_order_cancelled",
  "visit_reminder",
  "follow_up_due",
  "turn_near",
  "waitlist_offer",
]);

/** In-app messages to a user about something that happened to their bookings or orders. */
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: notificationKindEnum("kind").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    /** Client path to open, e.g. /appointment-details/<id> */
    link: text("link"),
    readAt: timestamp("read_at", { withTimezone: true }),
    /** Set on reminders so each one is sent once, e.g. "visit:<appointment id>". */
    refKey: text("ref_key"),
    createdAt: createdAt(),
  },
  (t) => [
    index("notifications_user_created_idx").on(t.userId, t.createdAt),
    uniqueIndex("notifications_user_ref_key_unique").on(t.userId, t.refKey).where(sql`${t.refKey} IS NOT NULL`),
  ],
);

export const labOrders = pgTable(
  "lab_orders",
  {
    id: id(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id),
    // The visit whose prescription the tests were ordered from, if any.
    appointmentId: uuid("appointment_id").references(() => appointments.id, { onDelete: "set null" }),
    tests: jsonb("tests").$type<{ name: string; price: number }[]>().notNull(),
    status: labStatusEnum("status").notNull().default("pending"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    // Payment is taken by lab staff/admin before the report is uploaded.
    paidAt: timestamp("paid_at", { withTimezone: true }),
    paidAmount: integer("paid_amount"),
    paymentMethod: text("payment_method").$type<"cash" | "card" | "bkash">(),
    paidBy: uuid("paid_by").references(() => users.id),
    cancelReason: text("cancel_reason"),
    createdAt: createdAt(),
  },
  (t) => [index("lab_orders_appointment_idx").on(t.appointmentId)],
);

/** Lab test catalog managed by staff/admin. lab_orders keep their own {name, price} snapshots. */
export const labTests = pgTable(
  "lab_tests",
  {
    code: text("code").primaryKey(),
    name: text("name").notNull(),
    price: integer("price").notNull(),
    category: text("category").$type<(typeof recordCategoryEnum.enumValues)[number]>().notNull(),
    isActive: boolean("is_active").notNull().default(true),
    // Set once the test has been ordered; such a test can only be disabled, never deleted.
    everOrdered: boolean("ever_ordered").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("lab_tests_name_lower_unique").on(sql`lower(${t.name})`)],
);

export const medicalRecords = pgTable("medical_records", {
  id: id(),
  patientId: uuid("patient_id")
    .notNull()
    .references(() => patients.id),
  category: recordCategoryEnum("category").notNull(),
  title: text("title").notNull(),
  testDate: date("test_date"),
  facility: text("facility"),
  fileKey: text("file_key").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  source: recordSourceEnum("source").notNull(),
  uploadedByUserId: uuid("uploaded_by_user_id")
    .notNull()
    .references(() => users.id),
  relatedDoctorId: uuid("related_doctor_id").references(() => doctors.id),
  labOrderId: uuid("lab_order_id").references((): AnyPgColumn => labOrders.id),
  createdAt: createdAt(),
}, (t) => [
  // A lab order gets exactly one report.
  uniqueIndex("medical_records_one_report_per_lab_order").on(t.labOrderId).where(sql`${t.labOrderId} is not null`),
]);

export const appointmentRecords = pgTable(
  "appointment_records",
  {
    appointmentId: uuid("appointment_id")
      .notNull()
      .references(() => appointments.id, { onDelete: "cascade" }),
    recordId: uuid("record_id")
      .notNull()
      .references(() => medicalRecords.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.appointmentId, t.recordId] })],
);

export const siteReviews = pgTable(
  "site_reviews",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    rating: smallint("rating").notNull(),
    text: text("text").notNull(),
    createdAt: createdAt(),
  },
  (t) => [check("site_reviews_rating_check", sql`${t.rating} BETWEEN 1 AND 5`)],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id),
    actorEmail: text("actor_email").notNull(),
    actorRole: text("actor_role").notNull(),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id"),
    summary: text("summary").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_logs_created_at_idx").on(t.createdAt), index("audit_logs_action_idx").on(t.action)],
);

/**
 * A doctor's personal assistant, invited by email. The invited person registers with that email
 * as role "assistant" and then sees only this doctor's appointment list (no records, notes or
 * prescriptions). Deleting the row removes the access at once.
 */
export const doctorAssistants = pgTable(
  "doctor_assistants",
  {
    id: id(),
    doctorId: uuid("doctor_id")
      .notNull()
      .references(() => doctors.id, { onDelete: "cascade" }),
    /** Stored lowercased. */
    email: text("email").notNull(),
    /** Set by the doctor when adding; null for rows created before these fields existed. */
    name: text("name"),
    phone: text("phone"),
    createdAt: createdAt(),
  },
  (t) => [unique("doctor_assistants_doctor_email_unique").on(t.doctorId, t.email), index("doctor_assistants_email_idx").on(t.email)],
);
