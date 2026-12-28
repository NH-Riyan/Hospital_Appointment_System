/**
 * Creates 10 demo patient accounts with family members, allergies and visit history, for demos and videos.
 * Run seed-doctors.ts first. Then seed-demo-lab-orders.ts adds lab orders for these patients.
 *
 *   npx tsx scripts/seed-demo-patients.ts
 *
 * Each account gets past visits with prescriptions (some reviewed), one upcoming visit for a few,
 * and today's queue for Dr. Tariqul Islam (he works every day). Accounts use firebase uid
 * demo-patient-NN, so nobody can sign in as them until scripts/set-demo-login.ts gives one a login.
 * Photos are AI-generated portraits; they show no real person. Running it twice changes nothing.
 */
import { eq, inArray, like } from "drizzle-orm";
import { requireConfig } from "../src/config";
import { createDb } from "../src/db/client";
import { appointments, doctorReviews, doctorSchedules, doctors, patients, prescriptions, users, type PrescriptionMedicine } from "../src/db/schema";
import { addDays, dhakaToday, weekdayOf } from "../src/lib/time";

type Relation = "self" | "father" | "mother" | "child" | "spouse" | "sibling";
type Person = {
  name: string;
  relation: Relation;
  gender: "male" | "female";
  dob: string;
  blood: string;
  allergies: string | null;
  history: string | null;
  photo: string;
};
type Visit = {
  who: string;
  doctor: string;
  daysAgo: number;
  diagnosis: string;
  medicines: PrescriptionMedicine[];
  tests: string[];
  advice: string;
  followUpInDays?: number;
  review?: [number, string];
};
type Account = { key: string; email: string; phone: string; address: string; people: Person[]; visits: Visit[]; upcoming?: { who: string; doctor: string; inDays: number } };

const photo = (slug: string) => `https://res.cloudinary.com/o1bw2ce7/image/upload/demo-portraits/${slug}.jpg`;
const med = (name: string, dose: string, frequency: string, duration: string, instructions: string): PrescriptionMedicine => ({
  name,
  dose,
  frequency,
  duration,
  instructions,
});
const dr = (slug: string) => `dr.${slug}@demo.medicare.test`;

const ACCOUNTS: Account[] = [
  {
    key: "01",
    email: "ayesha@demo.medicare.test",
    phone: "01815550001",
    address: "House 12, Road 5, Dhanmondi, Dhaka",
    people: [
      { name: "Ayesha Siddiqua", relation: "self", gender: "female", dob: "1992-04-11", blood: "B+", allergies: "Penicillin", history: "Mild asthma since childhood", photo: photo("ayesha-siddiqua") },
      { name: "Tanvir Ahmed", relation: "spouse", gender: "male", dob: "1988-02-14", blood: "O+", allergies: null, history: "High blood pressure", photo: photo("tanvir-ahmed") },
      { name: "Arian Ahmed", relation: "child", gender: "male", dob: "2017-06-20", blood: "B+", allergies: "Dust", history: null, photo: photo("arian-ahmed") },
      { name: "Rokeya Begum", relation: "mother", gender: "female", dob: "1962-09-05", blood: "A+", allergies: "Sulfa drugs", history: "Type 2 diabetes", photo: photo("rokeya-begum") },
    ],
    visits: [
      {
        who: "Ayesha Siddiqua",
        doctor: dr("kamrul-chowdhury"),
        daysAgo: 9,
        diagnosis: "Seasonal asthma flare",
        medicines: [med("Montelukast", "10 mg", "0+0+1", "30 days", "After meal"), med("Salbutamol inhaler", "100 mcg", "As needed", "Continue", "During breathlessness")],
        tests: ["Chest X-ray", "CBC"],
        advice: "Avoid dust and cold drinks. Keep the inhaler with you.",
        followUpInDays: 14,
        review: [5, "Explained everything clearly and was very patient."],
      },
      {
        who: "Arian Ahmed",
        doctor: dr("farhana-rahman"),
        daysAgo: 5,
        diagnosis: "Viral fever with cough",
        medicines: [med("Paracetamol syrup", "120 mg/5 ml", "1+1+1", "5 days", "After meal"), med("Cetirizine syrup", "5 mg/5 ml", "0+0+1", "7 days", "After meal")],
        tests: [],
        advice: "Plenty of fluids and rest. Come back if fever lasts more than 3 days.",
        review: [5, "My son was comfortable with her. Very kind doctor."],
      },
    ],
    upcoming: { who: "Rokeya Begum", doctor: dr("tariqul-islam"), inDays: 2 },
  },
  {
    key: "02",
    email: "rahim@demo.medicare.test",
    phone: "01815550002",
    address: "Flat 4B, Sector 7, Uttara, Dhaka",
    people: [
      { name: "Rahim Uddin", relation: "self", gender: "male", dob: "1980-11-03", blood: "O+", allergies: null, history: "Type 2 diabetes, on metformin", photo: photo("rahim-uddin") },
      { name: "Salma Khatun", relation: "spouse", gender: "female", dob: "1984-05-18", blood: "A+", allergies: "Seafood", history: null, photo: photo("salma-khatun") },
      { name: "Nabila Rahim", relation: "child", gender: "female", dob: "2012-01-09", blood: "O+", allergies: null, history: null, photo: photo("nabila-rahim") },
      { name: "Abdul Karim", relation: "father", gender: "male", dob: "1952-03-30", blood: "O-", allergies: "Aspirin", history: "Heart disease, stent placed in 2021", photo: photo("abdul-karim") },
    ],
    visits: [
      {
        who: "Rahim Uddin",
        doctor: dr("tariqul-islam"),
        daysAgo: 12,
        diagnosis: "Type 2 diabetes, sugar not controlled",
        medicines: [med("Metformin", "500 mg", "1+0+1", "Continue", "After meal"), med("Linagliptin", "5 mg", "1+0+0", "30 days", "Before meal")],
        tests: ["HbA1c", "Fasting blood sugar", "Lipid profile"],
        advice: "Walk 30 minutes every day. Avoid sweets and white rice at night.",
        followUpInDays: 30,
        review: [4, "Good advice on diet. Waiting time was a bit long."],
      },
      {
        who: "Abdul Karim",
        doctor: dr("mahmudul-hasan"),
        daysAgo: 7,
        diagnosis: "Stable angina, routine follow-up after stent",
        medicines: [med("Clopidogrel", "75 mg", "1+0+0", "Continue", "After meal"), med("Atorvastatin", "20 mg", "0+0+1", "Continue", "After meal"), med("Bisoprolol", "2.5 mg", "1+0+0", "Continue", "After meal")],
        tests: ["ECG", "Echocardiogram", "Lipid profile"],
        advice: "No aspirin because of allergy. Report chest pain at once.",
        followUpInDays: 60,
        review: [5, "Very experienced. My father feels safe with him."],
      },
    ],
  },
  {
    key: "03",
    email: "farzana@demo.medicare.test",
    phone: "01815550003",
    address: "Road 11, Banani, Dhaka",
    people: [
      { name: "Farzana Haque", relation: "self", gender: "female", dob: "1995-01-07", blood: "AB+", allergies: "Peanuts", history: "Migraine", photo: photo("farzana-haque") },
      { name: "Mizanur Haque", relation: "father", gender: "male", dob: "1960-07-12", blood: "B+", allergies: null, history: "High blood pressure", photo: photo("mizanur-haque") },
      { name: "Shahana Haque", relation: "mother", gender: "female", dob: "1966-10-02", blood: "AB+", allergies: "Dust", history: "Arthritis in both knees", photo: photo("shahana-haque") },
    ],
    visits: [
      {
        who: "Farzana Haque",
        doctor: dr("tanzil-rahman"),
        daysAgo: 6,
        diagnosis: "Migraine without aura",
        medicines: [med("Naproxen", "500 mg", "As needed", "During attack", "After meal"), med("Propranolol", "20 mg", "1+0+1", "60 days", "After meal")],
        tests: ["MRI of brain"],
        advice: "Sleep on time, drink enough water, keep a headache diary.",
        followUpInDays: 21,
        review: [5, "Finally understood what triggers my headaches."],
      },
    ],
    upcoming: { who: "Shahana Haque", doctor: dr("ashraful-alam"), inDays: 3 },
  },
  {
    key: "04",
    email: "mahmud@demo.medicare.test",
    phone: "01815550004",
    address: "Block C, Bashundhara R/A, Dhaka",
    people: [
      { name: "Mahmud Hasan", relation: "self", gender: "male", dob: "1987-08-22", blood: "A+", allergies: null, history: null, photo: photo("mahmud-hasan") },
      { name: "Nusrat Hasan", relation: "spouse", gender: "female", dob: "1991-12-01", blood: "B+", allergies: "Penicillin", history: "Hypothyroidism", photo: photo("nusrat-hasan") },
      { name: "Rayan Hasan", relation: "child", gender: "male", dob: "2016-03-15", blood: "A+", allergies: "Egg", history: null, photo: photo("rayan-hasan") },
      { name: "Aisha Hasan", relation: "child", gender: "female", dob: "2024-05-10", blood: "B+", allergies: null, history: null, photo: photo("aisha-hasan") },
    ],
    visits: [
      {
        who: "Nusrat Hasan",
        doctor: dr("nusrat-jahan"),
        daysAgo: 10,
        diagnosis: "Hypothyroidism, routine check",
        medicines: [med("Levothyroxine", "50 mcg", "1+0+0", "Continue", "Empty stomach, 30 minutes before breakfast")],
        tests: ["TSH", "Free T4"],
        advice: "Take the tablet at the same time every morning.",
        followUpInDays: 45,
      },
      {
        who: "Aisha Hasan",
        doctor: dr("farhana-rahman"),
        daysAgo: 4,
        diagnosis: "Routine growth check and vaccination advice",
        medicines: [med("Vitamin D drops", "400 IU", "1+0+0", "3 months", "After feeding")],
        tests: [],
        advice: "Growth is normal for her age. Next vaccine due in 2 weeks.",
        review: [5, "Very gentle with my baby."],
      },
    ],
  },
  {
    key: "05",
    email: "sadia@demo.medicare.test",
    phone: "01815550005",
    address: "Mirpur 10, Dhaka",
    people: [
      { name: "Sadia Islam", relation: "self", gender: "female", dob: "1997-05-26", blood: "B-", allergies: "Dust, Pollen", history: "Allergic rhinitis", photo: photo("sadia-islam") },
      { name: "Imran Islam", relation: "sibling", gender: "male", dob: "2001-09-19", blood: "B+", allergies: null, history: null, photo: photo("imran-islam") },
    ],
    visits: [
      {
        who: "Sadia Islam",
        doctor: dr("sadia-afrin"),
        daysAgo: 8,
        diagnosis: "Allergic skin rash (urticaria)",
        medicines: [med("Fexofenadine", "120 mg", "0+0+1", "14 days", "After meal"), med("Calamine lotion", "", "Twice daily", "7 days", "Apply on the rash")],
        tests: ["Serum IgE"],
        advice: "Avoid dust and new cosmetics until the rash settles.",
        review: [4, "Helpful and friendly."],
      },
    ],
    upcoming: { who: "Imran Islam", doctor: dr("zubayer-ahmed"), inDays: 1 },
  },
  {
    key: "06",
    email: "kamal@demo.medicare.test",
    phone: "01815550006",
    address: "Agrabad, Chattogram",
    people: [
      { name: "Kamal Hossain", relation: "self", gender: "male", dob: "1964-02-17", blood: "O+", allergies: "Ibuprofen", history: "High blood pressure, kidney stones in 2019", photo: photo("kamal-hossain") },
      { name: "Jahanara Begum", relation: "spouse", gender: "female", dob: "1968-06-08", blood: "A-", allergies: null, history: "Type 2 diabetes", photo: photo("jahanara-begum") },
    ],
    visits: [
      {
        who: "Kamal Hossain",
        doctor: dr("rafiqul-haque"),
        daysAgo: 11,
        diagnosis: "Hypertension with palpitations",
        medicines: [med("Amlodipine", "5 mg", "1+0+0", "Continue", "After meal"), med("Losartan", "50 mg", "0+0+1", "Continue", "After meal")],
        tests: ["ECG", "Serum creatinine", "Holter monitoring"],
        advice: "Less salt, no ibuprofen for pain. Check blood pressure at home daily.",
        followUpInDays: 30,
        review: [4, "Careful and thorough."],
      },
      {
        who: "Jahanara Begum",
        doctor: dr("sharmin-sultana"),
        daysAgo: 3,
        diagnosis: "Type 2 diabetes, review",
        medicines: [med("Gliclazide", "80 mg", "1+0+0", "Continue", "Before breakfast")],
        tests: ["HbA1c"],
        advice: "Check sugar twice a week and bring the record next time.",
      },
    ],
  },
  {
    key: "07",
    email: "nadia@demo.medicare.test",
    phone: "01815550007",
    address: "Zindabazar, Sylhet",
    people: [
      { name: "Nadia Rahman", relation: "self", gender: "female", dob: "1990-03-12", blood: "A+", allergies: "Latex", history: null, photo: photo("nadia-rahman") },
      { name: "Sabbir Rahman", relation: "spouse", gender: "male", dob: "1986-07-25", blood: "O+", allergies: null, history: "Fatty liver", photo: photo("sabbir-rahman") },
      { name: "Ehan Rahman", relation: "child", gender: "male", dob: "2015-11-30", blood: "A+", allergies: "Milk (lactose)", history: null, photo: photo("ehan-rahman") },
      { name: "Raisa Rahman", relation: "child", gender: "female", dob: "2019-08-14", blood: "O+", allergies: null, history: "Asthma", photo: photo("raisa-rahman") },
    ],
    visits: [
      {
        who: "Nadia Rahman",
        doctor: dr("maliha-karim"),
        daysAgo: 13,
        diagnosis: "Irregular periods, suspected PCOS",
        medicines: [med("Metformin", "500 mg", "0+0+1", "90 days", "After meal"), med("Folic acid", "5 mg", "1+0+0", "90 days", "After meal")],
        tests: ["Ultrasound of lower abdomen", "TSH", "Fasting blood sugar"],
        advice: "Regular exercise and a balanced diet help a lot with PCOS.",
        followUpInDays: 30,
        review: [5, "Made me feel comfortable talking about it."],
      },
      {
        who: "Raisa Rahman",
        doctor: dr("farhana-rahman"),
        daysAgo: 2,
        diagnosis: "Asthma, mild wheeze",
        medicines: [med("Salbutamol syrup", "2 mg/5 ml", "1+1+1", "5 days", "After meal")],
        tests: [],
        advice: "Keep her away from smoke and dust.",
      },
    ],
  },
  {
    key: "08",
    email: "arif@demo.medicare.test",
    phone: "01815550008",
    address: "Shaheb Bazar, Rajshahi",
    people: [
      { name: "Arif Chowdhury", relation: "self", gender: "male", dob: "1994-12-05", blood: "B+", allergies: null, history: "Lower back pain from desk work", photo: photo("arif-chowdhury") },
      { name: "Momtaz Chowdhury", relation: "mother", gender: "female", dob: "1965-04-21", blood: "B+", allergies: "Penicillin", history: "Osteoporosis", photo: photo("momtaz-chowdhury") },
      { name: "Habibur Chowdhury", relation: "father", gender: "male", dob: "1958-01-11", blood: "A+", allergies: null, history: "COPD", photo: photo("habibur-chowdhury") },
    ],
    visits: [
      {
        who: "Arif Chowdhury",
        doctor: dr("ashraful-alam"),
        daysAgo: 6,
        diagnosis: "Mechanical low back pain",
        medicines: [med("Aceclofenac", "100 mg", "1+0+1", "7 days", "After meal"), med("Tolperisone", "50 mg", "1+0+1", "7 days", "After meal")],
        tests: ["X-ray of lumbar spine"],
        advice: "Sit straight, take a short walk every hour, start back exercises after the pain eases.",
        review: [5, "Practical advice that actually helped."],
      },
      {
        who: "Habibur Chowdhury",
        doctor: dr("kamrul-chowdhury"),
        daysAgo: 15,
        diagnosis: "COPD, stable",
        medicines: [med("Tiotropium inhaler", "18 mcg", "1+0+0", "Continue", "Morning")],
        tests: ["Spirometry"],
        advice: "Stop smoking completely. Get the flu vaccine this season.",
        followUpInDays: 60,
      },
    ],
  },
  {
    key: "09",
    email: "mim@demo.medicare.test",
    phone: "01815550009",
    address: "Sonadanga, Khulna",
    people: [
      { name: "Mim Akter", relation: "self", gender: "female", dob: "2000-06-18", blood: "O+", allergies: "Seafood", history: null, photo: photo("mim-akter") },
      { name: "Shirin Akter", relation: "mother", gender: "female", dob: "1973-02-27", blood: "O+", allergies: null, history: "Hypothyroidism", photo: photo("shirin-akter") },
    ],
    visits: [
      {
        who: "Mim Akter",
        doctor: dr("zubayer-ahmed"),
        daysAgo: 4,
        diagnosis: "Acute sinusitis",
        medicines: [med("Azithromycin", "500 mg", "1+0+0", "3 days", "Before meal"), med("Fluticasone nasal spray", "50 mcg", "1+0+1", "14 days", "Two puffs each nostril")],
        tests: [],
        advice: "Steam inhalation twice a day.",
        review: [4, "Quick and clear."],
      },
    ],
  },
  {
    key: "10",
    email: "sumon@demo.medicare.test",
    phone: "01815550010",
    address: "Kandirpar, Cumilla",
    people: [
      { name: "Sumon Mia", relation: "self", gender: "male", dob: "1993-09-09", blood: "AB-", allergies: null, history: null, photo: photo("sumon-mia") },
      { name: "Lima Akter", relation: "spouse", gender: "female", dob: "1997-01-23", blood: "B+", allergies: "Sulfa drugs", history: "Pregnant, 24 weeks", photo: photo("lima-akter") },
      { name: "Tasnia Mia", relation: "child", gender: "female", dob: "2018-10-05", blood: "AB+", allergies: null, history: null, photo: photo("tasnia-mia") },
    ],
    visits: [
      {
        who: "Lima Akter",
        doctor: dr("nusrat-jahan"),
        daysAgo: 14,
        diagnosis: "Normal pregnancy, 22 weeks",
        medicines: [med("Iron + Folic acid", "", "0+1+0", "Continue", "After meal"), med("Calcium + Vitamin D", "500 mg", "0+0+1", "Continue", "After meal")],
        tests: ["Anomaly scan (ultrasound)", "CBC", "Urine R/E"],
        advice: "Eat well, rest on the left side, come at once if there is bleeding or pain.",
        followUpInDays: 28,
        review: [5, "Very caring during the whole pregnancy."],
      },
    ],
    upcoming: { who: "Lima Akter", doctor: dr("nusrat-jahan"), inDays: 4 },
  },
];

/** Today's queue for the demo doctor: profile name and status, by serial. */
const TODAY_QUEUE: Array<[string, "completed" | "checked_in" | "booked"]> = [
  ["Kamal Hossain", "completed"],
  ["Rokeya Begum", "completed"],
  ["Rahim Uddin", "checked_in"],
  ["Tanvir Ahmed", "booked"],
  ["Mizanur Haque", "booked"],
  ["Sabbir Rahman", "booked"],
  ["Habibur Chowdhury", "booked"],
  ["Shirin Akter", "booked"],
];
const TODAY_DOCTOR = dr("tariqul-islam");

/** The nearest day on or before `from` (going back) or after (going forward) that the doctor works. */
function workingDay(days: Set<number>, from: string, step: 1 | -1): string {
  let d = from;
  for (let i = 0; i < 14; i++, d = addDays(d, step)) if (days.has(weekdayOf(d))) return d;
  throw new Error("doctor has no working day");
}

/** Serial numbers per doctor and day; the demo doctors start with no appointments. */
function nextSerial(doctorId: string, date: string, used: Map<string, number>) {
  const k = `${doctorId}|${date}`;
  const n = (used.get(k) ?? 0) + 1;
  used.set(k, n);
  return n;
}

async function main() {
  const { db, pool } = createDb(requireConfig("DATABASE_URL"));
  try {
    const existing = await db.select({ id: users.id }).from(users).where(like(users.firebaseUid, "demo-patient-%")).limit(1);
    if (existing.length) return console.log("Demo patients already exist; nothing to do.");

    const docRows = await db
      .select({ id: doctors.id, email: users.email, fee: doctors.consultationFee })
      .from(doctors)
      .innerJoin(users, eq(users.id, doctors.userId))
      .where(like(users.email, "dr.%@demo.medicare.test"));
    const doctorByEmail = new Map(docRows.map((d) => [d.email, d]));
    if (doctorByEmail.size < 12) throw new Error("Run seed-doctors.ts first: expected the 12 demo doctors.");
    const sched = await db.select({ doctorId: doctorSchedules.doctorId, weekday: doctorSchedules.weekday }).from(doctorSchedules).where(inArray(doctorSchedules.doctorId, docRows.map((d) => d.id)));
    const daysOf = (doctorId: string) => new Set(sched.filter((s) => s.doctorId === doctorId).map((s) => s.weekday));
    const doc = (email: string) => {
      const d = doctorByEmail.get(email);
      if (!d) throw new Error(`no demo doctor ${email}`);
      return d;
    };

    const today = dhakaToday(new Date());
    const serials = new Map<string, number>();
    const profileByName = new Map<string, { id: string; userId: string }>();

    await db.transaction(async (tx) => {
      for (const a of ACCOUNTS) {
        const self = a.people.find((p) => p.relation === "self")!;
        const [user] = await tx
          .insert(users)
          .values({ firebaseUid: `demo-patient-${a.key}`, email: a.email, role: "patient", name: self.name, phone: a.phone, photoUrl: self.photo })
          .returning({ id: users.id });
        for (const p of a.people) {
          const [row] = await tx
            .insert(patients)
            .values({
              accountUserId: user.id,
              relation: p.relation,
              fullName: p.name,
              dob: p.dob,
              gender: p.gender,
              bloodGroup: p.blood,
              phone: p.relation === "self" ? a.phone : null,
              allergies: p.allergies,
              medicalHistory: p.history,
              address: a.address,
              emergencyContactName: p.relation === "self" ? a.people.find((x) => x.relation !== "self")?.name ?? null : null,
              emergencyContactPhone: p.relation === "self" ? `0171${a.phone.slice(4)}` : null,
              photoUrl: p.relation === "self" ? null : p.photo,
            })
            .returning({ id: patients.id });
          profileByName.set(p.name, { id: row.id, userId: user.id });
        }
      }

      const book = async (who: string, email: string, date: string, status: "booked" | "checked_in" | "completed", at?: Date) => {
        const p = profileByName.get(who);
        if (!p) throw new Error(`no profile ${who}`);
        const d = doc(email);
        const serialNo = nextSerial(d.id, date, serials);
        const [row] = await tx
          .insert(appointments)
          .values({
            patientId: p.id,
            doctorId: d.id,
            bookedByUserId: p.userId,
            date,
            serialNo,
            type: "consultation",
            fee: d.fee ?? 800,
            status,
            checkedInAt: status === "booked" ? null : (at ?? new Date()),
            completedAt: status === "completed" ? (at ?? new Date()) : null,
          })
          .returning({ id: appointments.id });
        return { id: row.id, doctorId: d.id };
      };

      for (const a of ACCOUNTS) {
        for (const v of a.visits) {
          const d = doc(v.doctor);
          const date = workingDay(daysOf(d.id), addDays(today, -v.daysAgo), -1);
          const at = new Date(`${date}T12:00:00Z`);
          const appt = await book(v.who, v.doctor, date, "completed", at);
          await tx.insert(prescriptions).values({
            appointmentId: appt.id,
            diagnosis: v.diagnosis,
            medicines: v.medicines,
            tests: v.tests,
            advice: v.advice,
            followUpDate: v.followUpInDays ? addDays(date, v.followUpInDays) : null,
            createdAt: at,
            updatedAt: at,
          });
          if (v.review) await tx.insert(doctorReviews).values({ appointmentId: appt.id, doctorId: appt.doctorId, rating: v.review[0], comment: v.review[1], createdAt: at, updatedAt: at });
        }
        if (a.upcoming) {
          const d = doc(a.upcoming.doctor);
          await book(a.upcoming.who, a.upcoming.doctor, workingDay(daysOf(d.id), addDays(today, a.upcoming.inDays), 1), "booked");
        }
      }

      for (const [who, status] of TODAY_QUEUE) {
        const appt = await book(who, TODAY_DOCTOR, today, status);
        if (status === "completed") {
          await tx.insert(prescriptions).values({
            appointmentId: appt.id,
            diagnosis: "Blood pressure review",
            medicines: [med("Amlodipine", "5 mg", "1+0+0", "Continue", "After meal")],
            tests: ["Serum creatinine"],
            advice: "Less salt. Check blood pressure at home.",
          });
        }
      }
    });

    const visits = ACCOUNTS.reduce((n, a) => n + a.visits.length, 0);
    console.log(`Created ${ACCOUNTS.length} demo accounts with ${profileByName.size} profiles, ${visits} past visits with prescriptions,`);
    console.log(`${ACCOUNTS.filter((a) => a.upcoming).length} upcoming visits and ${TODAY_QUEUE.length} appointments today with Dr. Tariqul Islam.`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
