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

const DEMO_DOCTORS: readonly DemoDoctor[] = [
  {
    firebaseUid: "demo-doctor-01",
    email: "dr.tariqul-islam@demo.medicare.test",
    name: "Dr. Tariqul Islam",
    phone: "01711234501",
    photoUrl: "https://randomuser.me/api/portraits/men/11.jpg",
    departmentName: "Medicine",
    specialty: "Internal Medicine",
    degrees: "MBBS, FCPS (Medicine)",
    bmdcRegNo: "A-24105",
    experienceYears: 18,
    consultationFee: 1000,
    reportReviewFee: 500,
    bio: "Dr. Tariqul Islam is a senior internal medicine consultant focusing on chronic metabolic disorders, infectious diseases, and preventive adult care. He has nearly two decades of clinical experience managing complex multi-system illnesses in Dhaka.",
    schedules: [0, 1, 2, 3, 4].map((weekday) => ({
      weekday,
      startTime: "17:00",
      endTime: "21:00",
      maxPatients: 30,
      avgMinutes: 10,
    })),
  },
  {
    firebaseUid: "demo-doctor-02",
    email: "dr.nusrat-jahan@demo.medicare.test",
    name: "Dr. Nusrat Jahan",
    phone: "01712345602",
    photoUrl: "https://randomuser.me/api/portraits/women/21.jpg",
    departmentName: "Gynecology & Obstetrics",
    specialty: "Obstetrics & Gynecology",
    degrees: "MBBS, FCPS (Obs & Gynae)",
    bmdcRegNo: "A-28742",
    experienceYears: 14,
    consultationFee: 1200,
    reportReviewFee: 600,
    bio: "Dr. Nusrat Jahan specializes in high-risk pregnancy care, reproductive health, and minimally invasive gynecological procedures. She is committed to evidence-based maternal counseling and compassionate patient follow-up.",
    schedules: [6, 0, 2, 4].map((weekday) => ({
      weekday,
      startTime: "16:00",
      endTime: "20:00",
      maxPatients: 24,
      avgMinutes: 12,
    })),
  },
  {
    firebaseUid: "demo-doctor-03",
    email: "dr.mahmudul-hasan@demo.medicare.test",
    name: "Dr. Mahmudul Hasan",
    phone: "01713456703",
    photoUrl: "https://randomuser.me/api/portraits/men/32.jpg",
    departmentName: "Cardiology",
    specialty: "Interventional Cardiology",
    degrees: "MBBS, MD (Cardiology), FACC",
    bmdcRegNo: "A-19384",
    experienceYears: 24,
    consultationFee: 1500,
    reportReviewFee: 800,
    bio: "Dr. Mahmudul Hasan is a senior cardiologist experienced in coronary artery disease, hypertension, and heart failure management. He combines thorough diagnostic evaluation with structured long-term cardiac rehabilitation plans.",
    schedules: [6, 1, 3].map((weekday) => ({
      weekday,
      startTime: "18:00",
      endTime: "21:30",
      maxPatients: 20,
      avgMinutes: 15,
    })),
  },
  {
    firebaseUid: "demo-doctor-04",
    email: "dr.farhana-rahman@demo.medicare.test",
    name: "Dr. Farhana Rahman",
    phone: "01714567804",
    photoUrl: "https://randomuser.me/api/portraits/women/33.jpg",
    departmentName: "Pediatrics",
    specialty: "Pediatrics & Neonatology",
    degrees: "MBBS, DCH, FCPS (Pediatrics)",
    bmdcRegNo: "A-35619",
    experienceYears: 9,
    consultationFee: 800,
    reportReviewFee: 400,
    bio: "Dr. Farhana Rahman cares for newborns, infants, and adolescents with a focus on childhood nutrition, immunization, and respiratory infections. Parents appreciate her calm, practical guidance during both routine checkups and acute visits.",
    schedules: [6, 0, 1, 2, 3, 4].map((weekday) => ({
      weekday,
      startTime: "10:00",
      endTime: "14:00",
      maxPatients: 35,
      avgMinutes: 8,
    })),
  },
  {
    firebaseUid: "demo-doctor-05",
    email: "dr.ashraful-alam@demo.medicare.test",
    name: "Dr. Ashraful Alam",
    phone: "01715678905",
    photoUrl: "https://randomuser.me/api/portraits/men/45.jpg",
    departmentName: "Orthopedics",
    specialty: "Orthopedic & Trauma Surgery",
    degrees: "MBBS, MS (Orthopedics)",
    bmdcRegNo: "A-22910",
    experienceYears: 16,
    consultationFee: 1100,
    reportReviewFee: 500,
    bio: "Dr. Ashraful Alam treats fractures, sports injuries, degenerative joint conditions, and spinal pain. He emphasizes accurate imaging review and coordinated physiotherapy alongside surgical care when required.",
    schedules: [0, 1, 3, 4].map((weekday) => ({
      weekday,
      startTime: "17:00",
      endTime: "20:30",
      maxPatients: 25,
      avgMinutes: 10,
    })),
  },
  {
    firebaseUid: "demo-doctor-06",
    email: "dr.sadia-afrin@demo.medicare.test",
    name: "Dr. Sadia Afrin",
    phone: "01716789006",
    photoUrl: "https://randomuser.me/api/portraits/women/44.jpg",
    departmentName: "Dermatology",
    specialty: "Clinical Dermatology",
    degrees: "MBBS, DDV, FCPS (Dermatology)",
    bmdcRegNo: "A-41208",
    experienceYears: 7,
    consultationFee: 700,
    reportReviewFee: 300,
    bio: "Dr. Sadia Afrin diagnoses and treats eczema, psoriasis, acne, fungal infections, and hair disorders across all age groups. Her practice focuses on clear treatment regimens tailored to everyday skincare habits.",
    schedules: [6, 1, 2, 4].map((weekday) => ({
      weekday,
      startTime: "15:00",
      endTime: "19:00",
      maxPatients: 28,
      avgMinutes: 10,
    })),
  },
  {
    firebaseUid: "demo-doctor-07",
    email: "dr.kamrul-chowdhury@demo.medicare.test",
    name: "Dr. Kamrul Chowdhury",
    phone: "01717890107",
    photoUrl: "https://randomuser.me/api/portraits/men/54.jpg",
    departmentName: "ENT",
    specialty: "Otolaryngology (ENT)",
    degrees: "MBBS, DLO, FCPS (ENT)",
    bmdcRegNo: "A-31047",
    experienceYears: 12,
    consultationFee: 900,
    reportReviewFee: 400,
    bio: "Dr. Kamrul Chowdhury manages sinus disorders, hearing loss, tonsillitis, and voice-related conditions for adults and children. He performs endoscopic outpatient evaluations to support timely diagnosis.",
    schedules: [6, 0, 2, 3].map((weekday) => ({
      weekday,
      startTime: "17:30",
      endTime: "21:00",
      maxPatients: 22,
      avgMinutes: 12,
    })),
  },
  {
    firebaseUid: "demo-doctor-08",
    email: "dr.tasnim-tabassum@demo.medicare.test",
    name: "Dr. Tasnim Tabassum",
    phone: "01718901208",
    photoUrl: "https://randomuser.me/api/portraits/women/56.jpg",
    departmentName: "Neurology",
    specialty: "Clinical Neurology",
    degrees: "MBBS, MD (Neurology)",
    bmdcRegNo: "A-18452",
    experienceYears: 21,
    consultationFee: 1400,
    reportReviewFee: 700,
    bio: "Dr. Tasnim Tabassum is a consultant neurologist specializing in migraine, epilepsy, peripheral neuropathy, and post-stroke recovery. She takes time to review longitudinal imaging and medication histories in detail.",
    schedules: [0, 2, 4].map((weekday) => ({
      weekday,
      startTime: "18:00",
      endTime: "21:00",
      maxPatients: 16,
      avgMinutes: 15,
    })),
  },
  {
    firebaseUid: "demo-doctor-09",
    email: "dr.rafiqul-haque@demo.medicare.test",
    name: "Dr. Rafiqul Haque",
    phone: "01719012309",
    photoUrl: "https://randomuser.me/api/portraits/men/63.jpg",
    departmentName: "Gastroenterology",
    specialty: "Gastroenterology & Hepatology",
    degrees: "MBBS, MD (Gastroenterology)",
    bmdcRegNo: "A-15923",
    experienceYears: 27,
    consultationFee: 1300,
    reportReviewFee: 600,
    bio: "Dr. Rafiqul Haque has extensive experience treating acid peptic disease, inflammatory bowel conditions, and chronic liver disorders. His consultations pair diagnostic clarity with practical dietary guidance.",
    schedules: [6, 0, 1, 3].map((weekday) => ({
      weekday,
      startTime: "10:00",
      endTime: "13:30",
      maxPatients: 18,
      avgMinutes: 15,
    })),
  },
  {
    firebaseUid: "demo-doctor-10",
    email: "dr.maliha-karim@demo.medicare.test",
    name: "Dr. Maliha Karim",
    phone: "01720123410",
    photoUrl: "https://randomuser.me/api/portraits/women/68.jpg",
    departmentName: "Ophthalmology",
    specialty: "Ophthalmology & Cataract Surgery",
    degrees: "MBBS, DO, MS (Ophthalmology)",
    bmdcRegNo: "A-44891",
    experienceYears: 5,
    consultationFee: 600,
    reportReviewFee: 250,
    bio: "Dr. Maliha Karim provides comprehensive eye exams, diabetic retinopathy screening, glaucoma follow-up, and cataract evaluation. She ensures every patient leaves with a clear vision care plan.",
    schedules: [
      { weekday: 6, startTime: "16:00", endTime: "19:30", maxPatients: 30, avgMinutes: 10 },
      { weekday: 1, startTime: "16:00", endTime: "19:30", maxPatients: 30, avgMinutes: 10 },
      { weekday: 2, startTime: "16:00", endTime: "19:30", maxPatients: 30, avgMinutes: 10 },
      { weekday: 3, startTime: "16:00", endTime: "19:30", maxPatients: 30, avgMinutes: 10 },
      { weekday: 5, startTime: "10:00", endTime: "13:00", maxPatients: 20, avgMinutes: 10 },
    ],
  },
  {
    firebaseUid: "demo-doctor-11",
    email: "dr.zubayer-ahmed@demo.medicare.test",
    name: "Dr. Zubayer Ahmed",
    phone: "01711223311",
    photoUrl: "https://randomuser.me/api/portraits/men/76.jpg",
    departmentName: "Psychiatry",
    specialty: "Adult & Adolescent Psychiatry",
    degrees: "MBBS, MPhil (Psychiatry)",
    bmdcRegNo: "A-47230",
    experienceYears: 4,
    consultationFee: 500,
    reportReviewFee: 200,
    bio: "Dr. Zubayer Ahmed supports patients experiencing anxiety, mood disorders, sleep difficulties, and stress-related conditions. He offers structured, confidential consultations combining therapy planning and careful pharmacotherapy.",
    schedules: [0, 2, 4].map((weekday) => ({
      weekday,
      startTime: "15:00",
      endTime: "19:00",
      maxPatients: 15,
      avgMinutes: 20,
    })),
  },
  {
    firebaseUid: "demo-doctor-12",
    email: "dr.sharmin-sultana@demo.medicare.test",
    name: "Dr. Sharmin Sultana",
    phone: "01719887712",
    photoUrl: "https://randomuser.me/api/portraits/women/75.jpg",
    departmentName: "General Surgery",
    specialty: "General & Laparoscopic Surgery",
    degrees: "MBBS, FCPS (Surgery)",
    bmdcRegNo: "A-29564",
    experienceYears: 11,
    consultationFee: 950,
    reportReviewFee: 450,
    bio: "Dr. Sharmin Sultana evaluates gallbladder disease, hernias, thyroid nodules, and soft-tissue surgical cases. She focuses on minimally invasive surgical options and attentive post-operative recovery.",
    schedules: [6, 0, 1, 2, 4].map((weekday) => ({
      weekday,
      startTime: "09:30",
      endTime: "13:30",
      maxPatients: 25,
      avgMinutes: 12,
    })),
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
