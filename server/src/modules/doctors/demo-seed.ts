import { eq } from "drizzle-orm";
import type { Db } from "../../db/client";
import { departments, doctorSchedules, doctors, users } from "../../db/schema";

type DemoSchedule = {
  weekday: number;
  startTime: string;
  endTime: string;
  maxPatients: number;
  avgMinutes: number;
};

type DemoDoctor = {
  firebaseUid: string;
  email: string;
  name: string;
  phone: string;
  photoUrl: string;
  departmentName: string;
  specialty: string;
  degrees: string;
  bmdcRegNo: string;
  experienceYears: number;
  consultationFee: number;
  reportReviewFee: number;
  bio: string;
  schedules: DemoSchedule[];
};

/** The same sitting hours on each of the given weekdays (0 = Sunday). */
const weekly = (days: number[], startTime: string, endTime: string, maxPatients: number, avgMinutes: number): DemoSchedule[] =>
  days.map((weekday) => ({ weekday, startTime, endTime, maxPatients, avgMinutes }));

/**
 * Fictional doctors for the demo. Photos are AI-generated portraits; they show no real person.
 * Departments are uneven on purpose: some have three doctors, some one, several none.
 */
const DEMO_DOCTORS: readonly DemoDoctor[] = [
  {
    firebaseUid: "demo-doctor-01",
    email: "dr.tariqul-islam@demo.medicare.test",
    name: "Dr. Tariqul Islam",
    phone: "01711234501",
    photoUrl: "https://res.cloudinary.com/o1bw2ce7/image/upload/v1798442018/demo-portraits/dr-tariqul-islam.jpg",
    departmentName: "Medicine",
    specialty: "Internal Medicine",
    degrees: "MBBS, FCPS (Medicine), FRCP",
    bmdcRegNo: "A-14105",
    experienceYears: 28,
    consultationFee: 1200,
    reportReviewFee: 600,
    bio: "Senior consultant in internal medicine with long experience in diabetes, hypertension and elderly care.",
    schedules: weekly([6, 0, 1, 2, 3, 4, 5], "17:00", "21:00", 30, 10),
  },
  {
    firebaseUid: "demo-doctor-02",
    email: "dr.kamrul-chowdhury@demo.medicare.test",
    name: "Dr. Kamrul Chowdhury",
    phone: "01711234502",
    photoUrl: "https://res.cloudinary.com/o1bw2ce7/image/upload/v1798442018/demo-portraits/dr-kamrul-chowdhury.jpg",
    departmentName: "Medicine",
    specialty: "Internal Medicine & Diabetes",
    degrees: "MBBS, MD (Internal Medicine)",
    bmdcRegNo: "A-31047",
    experienceYears: 12,
    consultationFee: 900,
    reportReviewFee: 400,
    bio: "Treats fever, infections, thyroid problems and diabetes, with a focus on clear follow-up plans.",
    schedules: weekly([6, 0, 1, 2, 3, 4], "10:00", "14:00", 35, 8),
  },
  {
    firebaseUid: "demo-doctor-03",
    email: "dr.sharmin-sultana@demo.medicare.test",
    name: "Dr. Sharmin Sultana",
    phone: "01711234503",
    photoUrl: "https://res.cloudinary.com/o1bw2ce7/image/upload/v1798442018/demo-portraits/dr-sharmin-sultana.jpg",
    departmentName: "Medicine",
    specialty: "Family Medicine",
    degrees: "MBBS, FCGP",
    bmdcRegNo: "A-29564",
    experienceYears: 15,
    consultationFee: 800,
    reportReviewFee: 400,
    bio: "Family physician who looks after the whole family, from seasonal illness to long-term conditions.",
    schedules: weekly([6, 0, 1, 2, 3, 4, 5], "09:00", "13:00", 30, 10),
  },
  {
    firebaseUid: "demo-doctor-04",
    email: "dr.mahmudul-hasan@demo.medicare.test",
    name: "Dr. Mahmudul Hasan",
    phone: "01711234504",
    photoUrl: "https://res.cloudinary.com/o1bw2ce7/image/upload/v1798442018/demo-portraits/dr-mahmudul-hasan.jpg",
    departmentName: "Cardiology",
    specialty: "Interventional Cardiology",
    degrees: "MBBS, MD (Cardiology), FACC",
    bmdcRegNo: "A-19384",
    experienceYears: 22,
    consultationFee: 1500,
    reportReviewFee: 800,
    bio: "Interventional cardiologist treating chest pain, heart attack follow-up and high blood pressure.",
    schedules: weekly([6, 0, 1, 2, 3, 4], "18:00", "21:30", 20, 15),
  },
  {
    firebaseUid: "demo-doctor-05",
    email: "dr.rafiqul-haque@demo.medicare.test",
    name: "Dr. Rafiqul Haque",
    phone: "01711234505",
    photoUrl: "https://res.cloudinary.com/o1bw2ce7/image/upload/v1798442018/demo-portraits/dr-rafiqul-haque.jpg",
    departmentName: "Cardiology",
    specialty: "Clinical Cardiology",
    degrees: "MBBS, D-Card, FCPS (Cardiology)",
    bmdcRegNo: "A-25923",
    experienceYears: 10,
    consultationFee: 1000,
    reportReviewFee: 500,
    bio: "Focuses on heart rhythm problems, ECG and echo review, and preventive heart care.",
    schedules: weekly([6, 0, 1, 2, 3, 4, 5], "16:00", "20:00", 24, 12),
  },
  {
    firebaseUid: "demo-doctor-06",
    email: "dr.nusrat-jahan@demo.medicare.test",
    name: "Dr. Nusrat Jahan",
    phone: "01711234506",
    photoUrl: "https://res.cloudinary.com/o1bw2ce7/image/upload/v1798442017/demo-portraits/dr-nusrat-jahan.jpg",
    departmentName: "Gynecology & Obstetrics",
    specialty: "Obstetrics & Gynecology",
    degrees: "MBBS, FCPS (Obs & Gynae)",
    bmdcRegNo: "A-28742",
    experienceYears: 14,
    consultationFee: 1200,
    reportReviewFee: 600,
    bio: "Specialist in pregnancy care, high-risk pregnancy and women's reproductive health.",
    schedules: weekly([6, 0, 1, 2, 3, 4], "16:00", "20:00", 24, 12),
  },
  {
    firebaseUid: "demo-doctor-07",
    email: "dr.maliha-karim@demo.medicare.test",
    name: "Dr. Maliha Karim",
    phone: "01711234507",
    photoUrl: "https://res.cloudinary.com/o1bw2ce7/image/upload/v1798442018/demo-portraits/dr-maliha-karim.jpg",
    departmentName: "Gynecology & Obstetrics",
    specialty: "Gynecology & Infertility",
    degrees: "MBBS, MS (Obs & Gynae)",
    bmdcRegNo: "A-34891",
    experienceYears: 9,
    consultationFee: 1000,
    reportReviewFee: 500,
    bio: "Treats menstrual problems, PCOS and infertility with patient-friendly counselling.",
    schedules: weekly([6, 0, 1, 2, 3, 4, 5], "10:00", "13:30", 20, 10),
  },
  {
    firebaseUid: "demo-doctor-08",
    email: "dr.farhana-rahman@demo.medicare.test",
    name: "Dr. Farhana Rahman",
    phone: "01711234508",
    photoUrl: "https://res.cloudinary.com/o1bw2ce7/image/upload/v1798442018/demo-portraits/dr-farhana-rahman.jpg",
    departmentName: "Pediatrics",
    specialty: "Pediatrics & Neonatology",
    degrees: "MBBS, DCH, FCPS (Pediatrics)",
    bmdcRegNo: "A-35619",
    experienceYears: 9,
    consultationFee: 800,
    reportReviewFee: 400,
    bio: "Child specialist for newborn care, vaccination, growth and common childhood illness.",
    schedules: weekly([6, 0, 1, 2, 3, 4, 5], "10:00", "14:00", 35, 8),
  },
  {
    firebaseUid: "demo-doctor-09",
    email: "dr.ashraful-alam@demo.medicare.test",
    name: "Dr. Ashraful Alam",
    phone: "01711234509",
    photoUrl: "https://res.cloudinary.com/o1bw2ce7/image/upload/v1798442018/demo-portraits/dr-ashraful-alam.jpg",
    departmentName: "Orthopedics",
    specialty: "Orthopedic & Trauma Surgery",
    degrees: "MBBS, MS (Orthopedics)",
    bmdcRegNo: "A-22910",
    experienceYears: 16,
    consultationFee: 1100,
    reportReviewFee: 500,
    bio: "Treats fractures, joint pain, back pain and sports injuries.",
    schedules: weekly([6, 0, 1, 2, 3, 4], "17:00", "20:30", 25, 10),
  },
  {
    firebaseUid: "demo-doctor-10",
    email: "dr.sadia-afrin@demo.medicare.test",
    name: "Dr. Sadia Afrin",
    phone: "01711234510",
    photoUrl: "https://res.cloudinary.com/o1bw2ce7/image/upload/v1798442018/demo-portraits/dr-sadia-afrin.jpg",
    departmentName: "Dermatology",
    specialty: "Clinical Dermatology",
    degrees: "MBBS, DDV, FCPS (Dermatology)",
    bmdcRegNo: "A-41208",
    experienceYears: 7,
    consultationFee: 700,
    reportReviewFee: 300,
    bio: "Skin, hair and allergy specialist, including acne, eczema and skin infections.",
    schedules: weekly([6, 0, 1, 2, 3, 4, 5], "15:00", "19:00", 28, 10),
  },
  {
    firebaseUid: "demo-doctor-11",
    email: "dr.zubayer-ahmed@demo.medicare.test",
    name: "Dr. Zubayer Ahmed",
    phone: "01711234511",
    photoUrl: "https://res.cloudinary.com/o1bw2ce7/image/upload/v1798442018/demo-portraits/dr-zubayer-ahmed.jpg",
    departmentName: "ENT",
    specialty: "Otolaryngology (ENT)",
    degrees: "MBBS, DLO, FCPS (ENT)",
    bmdcRegNo: "A-47230",
    experienceYears: 6,
    consultationFee: 700,
    reportReviewFee: 300,
    bio: "Treats ear, nose and throat problems such as sinusitis, tonsillitis and hearing loss.",
    schedules: weekly([6, 0, 1, 2, 3, 4], "17:30", "21:00", 22, 12),
  },
  {
    firebaseUid: "demo-doctor-12",
    email: "dr.tanzil-rahman@demo.medicare.test",
    name: "Dr. Tanzil Rahman",
    phone: "01711234512",
    photoUrl: "https://res.cloudinary.com/o1bw2ce7/image/upload/v1798442018/demo-portraits/dr-tanzil-rahman.jpg",
    departmentName: "Neurology",
    specialty: "Clinical Neurology",
    degrees: "MBBS, MD (Neurology)",
    bmdcRegNo: "A-18452",
    experienceYears: 13,
    consultationFee: 1400,
    reportReviewFee: 700,
    bio: "Neurologist for headache, migraine, stroke follow-up, epilepsy and nerve pain.",
    schedules: weekly([6, 0, 1, 2, 3, 4], "18:00", "21:00", 16, 15),
  },
];
/** Idempotent: inserts missing demo doctors (one transaction per doctor), returns how many were inserted. */
export async function seedDemoDoctors(db: Db): Promise<number> {
  const deptRows = await db.select({ id: departments.id, name: departments.name }).from(departments);
  const deptByName = new Map(deptRows.map((d) => [d.name, d.id]));

  let inserted = 0;
  for (const doc of DEMO_DOCTORS) {
    const departmentId = deptByName.get(doc.departmentName);
    if (!departmentId) continue;

    // Drizzle PostgreSQL transaction API: https://orm.drizzle.team/docs/transactions
    const created = await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, doc.email))
        .limit(1);
      if (existing.length > 0) return false;

      // Drizzle insert returning API: https://orm.drizzle.team/docs/insert
      const [user] = await tx
        .insert(users)
        .values({
          firebaseUid: doc.firebaseUid,
          email: doc.email,
          role: "doctor",
          name: doc.name,
          phone: doc.phone,
          photoUrl: doc.photoUrl,
        })
        .returning({ id: users.id });

      const [doctor] = await tx
        .insert(doctors)
        .values({
          userId: user.id,
          departmentId,
          specialty: doc.specialty,
          degrees: doc.degrees,
          bmdcRegNo: doc.bmdcRegNo,
          experienceYears: doc.experienceYears,
          consultationFee: doc.consultationFee,
          reportReviewFee: doc.reportReviewFee,
          bio: doc.bio,
          status: "approved",
          // Submitted for review a few days before the admin approved it.
          submittedAt: new Date(Date.now() - 3 * 86_400_000),
          approvedAt: new Date(),
        })
        .returning({ id: doctors.id });

      await tx.insert(doctorSchedules).values(
        doc.schedules.map((s) => ({
          doctorId: doctor.id,
          weekday: s.weekday,
          startTime: s.startTime,
          endTime: s.endTime,
          maxPatients: s.maxPatients,
          avgMinutes: s.avgMinutes,
        })),
      );

      return true;
    });

    if (created) inserted++;
  }

  return inserted;
}
