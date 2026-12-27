import { and, asc, desc, eq, ilike, gte, lte, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../../db/client";
import { departments, doctorReviews, doctors, users } from "../../db/schema";
import { isUuid } from "../../lib/ids";
import { escapeLike } from "../../lib/like";
import { bookingWindow, isDateString } from "../../lib/time";
import { bookedCounts, isOpen, leaveKeys } from "./availability";
import { loadScheduleState, sessionOn } from "./schedules";

/** Visible reviews only (an admin-removed review never counts). */
const ratingAverage = sql<number | null>`(select round(avg(${doctorReviews.rating})::numeric, 1)::float8 from ${doctorReviews} where ${doctorReviews.doctorId} = ${doctors.id} and ${doctorReviews.removedAt} is null)`;
const ratingCount = sql<number>`(select count(*)::int from ${doctorReviews} where ${doctorReviews.doctorId} = ${doctors.id} and ${doctorReviews.removedAt} is null)`;

export const cardColumns = {
  id: doctors.id,
  name: users.name,
  photoUrl: users.photoUrl,
  specialty: doctors.specialty,
  departmentName: departments.name,
  degrees: doctors.degrees,
  experienceYears: doctors.experienceYears,
  consultationFee: doctors.consultationFee,
  reportReviewFee: doctors.reportReviewFee,
  ratingAverage,
  ratingCount,
  // A change waiting for admin review pauses booking; the card itself stays listed.
  underReview: sql<boolean>`(${doctors.pendingChanges} is not null)`,
};

export type DoctorCardDto = {
  id: string;
  name: string;
  photoUrl: string | null;
  specialty: string | null;
  departmentName: string | null;
  degrees: string | null;
  experienceYears: number | null;
  consultationFee: number | null;
  reportReviewFee: number | null;
  /** One decimal, null until the first review. */
  ratingAverage: number | null;
  ratingCount: number;
  underReview: boolean;
};

const SORTS = ["name_asc", "fee_asc", "fee_desc", "experience_desc", "rating_desc"] as const;
const intMin0 = z.coerce.number().int().min(0);

export function searchQuerySchema(window: string[]) {
  return z.object({
    q: z.string().trim().min(1).max(100).optional(),
    departmentId: z.string().refine(isUuid, "must be a uuid").optional(),
    availableOn: z
      .string()
      .refine((s) => isDateString(s) && window.includes(s), "must be a date inside the booking window")
      .optional(),
    maxFee: intMin0.optional(),
    minExperience: intMin0.optional(),
    sort: z.enum(SORTS).default("name_asc"),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(12),
  });
}

export type SearchQuery = z.infer<ReturnType<typeof searchQuerySchema>>;



export const approvedDoctor = and(eq(doctors.status, "approved"), eq(users.isActive, true));

function orderBy(sort: SearchQuery["sort"]) {
  const tail = [asc(users.name), asc(doctors.id)];
  if (sort === "fee_asc") return [sql`${doctors.consultationFee} asc nulls last`, ...tail];
  if (sort === "fee_desc") return [sql`${doctors.consultationFee} desc nulls last`, ...tail];
  if (sort === "experience_desc") return [sql`${doctors.experienceYears} desc nulls last`, ...tail];
  if (sort === "rating_desc") return [sql`${ratingAverage} desc nulls last`, sql`${ratingCount} desc`, ...tail];
  return tail;
}

export async function searchDoctors(db: Db, query: SearchQuery, now: Date) {
  const conds: (SQL | undefined)[] = [approvedDoctor];
  if (query.q) {
    const pat = `%${escapeLike(query.q)}%`;
    conds.push(or(ilike(users.name, pat), ilike(doctors.specialty, pat), ilike(doctors.degrees, pat)));
  }
  if (query.departmentId) conds.push(eq(doctors.departmentId, query.departmentId));
  if (query.maxFee !== undefined) conds.push(lte(doctors.consultationFee, query.maxFee));
  if (query.minExperience !== undefined) conds.push(gte(doctors.experienceYears, query.minExperience));
  const where = and(...conds);
  const order = orderBy(query.sort);
  const offset = (query.page - 1) * query.pageSize;

  const base = () =>
    db
      .select(cardColumns)
      .from(doctors)
      .innerJoin(users, eq(users.id, doctors.userId))
      .leftJoin(departments, eq(departments.id, doctors.departmentId));

  if (!query.availableOn) {
    const items = await base().where(where).orderBy(...order).limit(query.pageSize).offset(offset);
    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(doctors)
      .innerJoin(users, eq(users.id, doctors.userId))
      .where(where);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  // availableOn: needs per-date capacity and bookings, so fetch the (small) filtered set,
  // apply the shared isOpen rule, then paginate.
  const date = query.availableOn;
  const rows = await db
    .select({ ...cardColumns, bookingDays: doctors.bookingDays })
    .from(doctors)
    .innerJoin(users, eq(users.id, doctors.userId))
    .leftJoin(departments, eq(departments.id, doctors.departmentId))
    .where(where)
    .orderBy(...order);
  const ids = rows.map((r) => r.id);
  const [counts, leaves, scheduleState] = await Promise.all([
    bookedCounts(db, ids, [date], now),
    leaveKeys(db, ids, [date]),
    loadScheduleState(db, ids),
  ]);
  const open = rows
    .filter((r) => !r.underReview)
    .filter((r) => !leaves.has(`${r.id}|${date}`))
    .filter((r) => bookingWindow(now, r.bookingDays).includes(date))
    .filter((r) => {
      const s = sessionOn(scheduleState, r.id, date);
      return !!s && isOpen({ capacity: s.maxPatients, booked: counts.get(`${r.id}|${date}`) ?? 0, endTime: s.endTime, date, now });
    })
    .map(({ bookingDays: _b, ...card }) => card);
  return { items: open.slice(offset, offset + query.pageSize), total: open.length, page: query.page, pageSize: query.pageSize };
}

export async function loadApprovedDoctor(db: Db, id: string) {
  const [row] = await db
    .select({ ...cardColumns, bio: doctors.bio })
    .from(doctors)
    .innerJoin(users, eq(users.id, doctors.userId))
    .leftJoin(departments, eq(departments.id, doctors.departmentId))
    .where(and(eq(doctors.id, id), approvedDoctor));
  return row ?? null;
}

