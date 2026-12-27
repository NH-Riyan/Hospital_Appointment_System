import "dotenv/config";
import { config as loadClientEnv } from "dotenv";
import crypto from "node:crypto";
import { eq, inArray, or } from "drizzle-orm";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { requireConfig } from "../src/config";
import { createDb } from "../src/db/client";
import {
  appointmentRecords,
  appointments,
  departments,
  doctorDocuments,
  doctors,
  doctorSchedules,
  labOrders,
  medicalRecords,
  patients,
  siteReviews,
  users,
} from "../src/db/schema";
import { bookingWindow, dhakaToday, weekdayOf } from "../src/lib/time";
import { promoteToAdmin } from "../src/modules/users/admin-bootstrap";
import { cloudinaryStorage } from "../src/storage/storage";

loadClientEnv({ path: "../client/.env.local" });

const BASE_URL = "http://localhost:3000/api";

type StepResult = {
  name: string;
  ok: boolean;
  detail: string;
};

type HttpRes<T = unknown> = {
  status: number;
  data: T;
};

type ErrorBody = {
  error?: {
    code?: string;
    message?: string;
  };
};

function shortErrorCode(data: unknown): string {
  if (data && typeof data === "object" && "error" in data) {
    const err = (data as ErrorBody).error;
    if (err?.code) return err.code;
  }
  return "unexpected_response";
}

function sanitizeMessage(msg: string): string {
  return msg.replace(/https?:\/\/\S+/gi, "[url-redacted]").slice(0, 140);
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function assertStatus(res: HttpRes, expected: number): void {
  if (res.status !== expected) {
    const code = shortErrorCode(res.data);
    throw new Error(`HTTP ${res.status} (expected ${expected}, code=${code})`);
  }
}

function buildMinimalPdf(): Buffer {
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>\nendobj\n",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "ascii"));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, "ascii");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, "ascii");
}

async function api<T = unknown>(
  method: string,
  path: string,
  opts: { token?: string; json?: unknown; form?: FormData } = {},
): Promise<HttpRes<T>> {
  const headers: Record<string, string> = {};
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  let body: BodyInit | undefined;
  if (opts.form) {
    body = opts.form;
  } else if (opts.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.json);
  }
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, { method, headers, body });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "network_error";
    throw new Error(`request_failed: ${sanitizeMessage(msg)}`);
  }
  const text = await res.text();
  let data: unknown = null;
  if (text.length > 0) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  return { status: res.status, data: data as T };
}

async function fetchSignedUrlStatus(url: string): Promise<number> {
  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    throw new Error("signed_url_fetch_failed");
  }
  await res.arrayBuffer();
  return res.status;
}

function initFirebaseAdminAuth(): Auth {
  const projectId = requireConfig("FIREBASE_PROJECT_ID");
  const clientEmail = requireConfig("FIREBASE_CLIENT_EMAIL");
  const privateKey = requireConfig("FIREBASE_PRIVATE_KEY").replace(/\\n/g, "\n");
  const app =
    getApps()[0] ??
    initializeApp({
      credential: cert({ projectId, clientEmail, privateKey }),
    });
  return getAuth(app);
}

async function signInWithPassword(apiKey: string, email: string, password: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
  } catch {
    throw new Error("firebase_signin_network_error");
  }
  if (!res.ok) {
    throw new Error(`firebase_signin_failed HTTP ${res.status}`);
  }
  const body = (await res.json()) as { idToken?: string };
  if (!body.idToken) throw new Error("firebase_signin_missing_id_token");
  return body.idToken;
}

async function main() {
  const ts = Date.now();
  const apiKey = process.env.VITE_apiKey;
  if (!apiKey) {
    console.error("Missing required env var VITE_apiKey from ../client/.env.local");
    process.exit(1);
  }

  const { db, pool } = createDb(requireConfig("DATABASE_URL"));
  const storage = cloudinaryStorage();
  const adminAuth = initFirebaseAdminAuth();

  const emails = {
    patient: `e2e-patient-${ts}@demo.medicare.test`,
    doctor: `e2e-doctor-${ts}@demo.medicare.test`,
    admin: `e2e-admin-${ts}@demo.medicare.test`,
    unverified: `e2e-unverified-${ts}@demo.medicare.test`,
  };
  const createdUids: string[] = [];
  const results: StepResult[] = [];
  let setupError: string | null = null;

  async function step(name: string, fn: () => Promise<string | void>) {
    try {
      const info = await fn();
      const detail = info ?? "OK";
      results.push({ name, ok: true, detail });
      console.log(`[PASS] ${name} - ${detail}`);
    } catch (err) {
      const raw = err instanceof Error ? err.message : "unknown_error";
      const detail = sanitizeMessage(raw);
      results.push({ name, ok: false, detail });
      console.log(`[FAIL] ${name} - ${detail}`);
    }
  }

  let e2eDeptId: string | undefined;
  const e2eDeptNames = [`E2E Dept ${ts}`, `E2E Dept Updated ${ts}`];

  try {
    // Setup 4 Firebase users and fetch their ID tokens.
    const tokens: Record<keyof typeof emails, string> = {
      patient: "",
      doctor: "",
      admin: "",
      unverified: "",
    };

    try {
      const specs: { role: keyof typeof emails; emailVerified: boolean; displayName: string }[] = [
        { role: "patient", emailVerified: true, displayName: "E2E Patient" },
        { role: "doctor", emailVerified: true, displayName: "Dr. E2E Doctor" },
        { role: "admin", emailVerified: true, displayName: "E2E Admin" },
        { role: "unverified", emailVerified: false, displayName: "E2E Unverified" },
      ];
      for (const s of specs) {
        const password = crypto.randomBytes(18).toString("base64url") + "A1!";
        const userRecord = await adminAuth.createUser({
          email: emails[s.role],
          password,
          emailVerified: s.emailVerified,
          displayName: s.displayName,
        });
        createdUids.push(userRecord.uid);
        tokens[s.role] = await signInWithPassword(apiKey, emails[s.role], password);
      }
      console.log("Setup: created 4 Firebase users and obtained ID tokens.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "setup_failed";
      setupError = sanitizeMessage(msg);
      console.error(`Setup failed: ${setupError}`);
    }

    if (!setupError) {
      // Shared state across flows
      type DeptDto = { id: string; name: string; slug: string };
      type DoctorCard = {
        id: string;
        name: string;
        departmentName: string | null;
        consultationFee: number | null;
      };
      type AvailabilityDay = { date: string; working: boolean; open: boolean };
      type DoctorDetail = DoctorCard & {
        schedules: { weekday: number }[];
        availability: AvailabilityDay[];
      };
      type LabTest = { code: string; name: string; price: number };

      let depts: DeptDto[] = [];
      let demoDoctors: DoctorCard[] = [];
      let firstLabTest: LabTest | undefined;

      // 1. Health and public routes
      await step("1.1 GET /api/health", async () => {
        const res = await api<{ ok: boolean }>("GET", "/health");
        assertStatus(res, 200);
        assert(res.data?.ok === true, "expected ok: true");
        return "HTTP 200";
      });

      await step("1.2 GET /api/departments (>=16)", async () => {
        const res = await api<DeptDto[]>("GET", "/departments");
        assertStatus(res, 200);
        assert(Array.isArray(res.data) && res.data.length >= 16, `expected >=16 departments, got ${res.data?.length ?? 0}`);
        depts = res.data;
        return `HTTP 200 (${depts.length} departments)`;
      });

      await step("1.3 GET /api/doctors (>=12 + filter & sort)", async () => {
        const res = await api<{ items: DoctorCard[]; total: number }>("GET", "/doctors?pageSize=50");
        assertStatus(res, 200);
        assert(res.data && Array.isArray(res.data.items), "expected items array");
        assert(res.data.total >= 12 && res.data.items.length >= 12, `expected >=12 doctors, got total=${res.data.total}`);
        demoDoctors = res.data.items;

        const targetDept = depts.find((d) => d.name === demoDoctors[0]?.departmentName) ?? depts[0];
        if (targetDept) {
          const filtered = await api<{ items: DoctorCard[]; total: number }>(
            "GET",
            `/doctors?departmentId=${targetDept.id}&sort=fee_asc&pageSize=50`,
          );
          assertStatus(filtered, 200);
          assert(Array.isArray(filtered.data.items), "expected filtered items array");
          for (let i = 1; i < filtered.data.items.length; i++) {
            const prev = filtered.data.items[i - 1].consultationFee ?? Number.MAX_SAFE_INTEGER;
            const curr = filtered.data.items[i].consultationFee ?? Number.MAX_SAFE_INTEGER;
            assert(prev <= curr, "expected fee_asc sort order");
          }
        }
        return `HTTP 200 (total=${res.data.total})`;
      });

      await step("1.4 GET /api/doctors/:id", async () => {
        assert(demoDoctors.length > 0, "skipped: no demo doctors loaded");
        const res = await api<DoctorDetail>("GET", `/doctors/${demoDoctors[0].id}`);
        assertStatus(res, 200);
        assert(res.data.id === demoDoctors[0].id, "doctor id mismatch");
        assert(Array.isArray(res.data.schedules), "expected schedules array");
        assert(Array.isArray(res.data.availability) && res.data.availability.length === 7, "expected 7-day availability");
        return "HTTP 200";
      });

      await step("1.5 GET /api/lab-tests", async () => {
        const res = await api<LabTest[]>("GET", "/lab-tests");
        assertStatus(res, 200);
        assert(Array.isArray(res.data) && res.data.length > 0, "expected non-empty lab tests");
        firstLabTest = res.data[0];
        return `HTTP 200 (${res.data.length} tests)`;
      });

      await step("1.6 GET /api/site-reviews", async () => {
        const res = await api<unknown[]>("GET", "/site-reviews");
        assertStatus(res, 200);
        assert(Array.isArray(res.data), "expected site-reviews array");
        return `HTTP 200 (${res.data.length} reviews)`;
      });

      // 2. Unverified account
      await step("2.1 Unverified POST /api/auth/register -> 403 email_not_verified", async () => {
        const res = await api<ErrorBody>("POST", "/auth/register", {
          token: tokens.unverified,
          json: { role: "patient", name: "E2E Unverified" },
        });
        assertStatus(res, 403);
        assert(res.data?.error?.code === "email_not_verified", `got code=${shortErrorCode(res.data)}`);
        return "HTTP 403 email_not_verified";
      });

      await step("2.2 Unverified GET /api/me -> 403 email_not_verified", async () => {
        const res = await api<ErrorBody>("GET", "/me", { token: tokens.unverified });
        assertStatus(res, 403);
        assert(res.data?.error?.code === "email_not_verified", `got code=${shortErrorCode(res.data)}`);
        return "HTTP 403 email_not_verified";
      });

      // 3. Patient flow
      let patientUserId: string | undefined;
      let patientId: string | undefined;
      let patientCode: string | undefined;
      let demoDoctorId: string | undefined;
      let demoBookingId: string | undefined;
      let demoBookingDate: string | undefined;
      let labOrderId: string | undefined;

      await step("3.1 Patient POST /api/auth/register + GET /api/me", async () => {
        const reg = await api<{ id: string; role: string; patientId?: string; patientCode?: string }>(
          "POST",
          "/auth/register",
          { token: tokens.patient, json: { role: "patient", name: "E2E Patient", phone: "01700000001" } },
        );
        assertStatus(reg, 201);
        assert(reg.data.role === "patient" && reg.data.patientId && reg.data.patientCode, "missing patient fields");
        patientUserId = reg.data.id;
        patientId = reg.data.patientId;
        patientCode = reg.data.patientCode;

        const me = await api<{ patientCode?: string }>("GET", "/me", { token: tokens.patient });
        assertStatus(me, 200);
        assert(me.data.patientCode === patientCode, "patientCode mismatch on /me");
        return `HTTP 201/200 (${patientCode})`;
      });

      await step("3.2 Patient PUT /api/patients/me", async () => {
        assert(patientId, "skipped: patient not registered");
        const res = await api<{ address: string | null; bloodGroup: string | null; dob: string | null }>(
          "PUT",
          "/patients/me",
          {
            token: tokens.patient,
            json: { address: "123 E2E Street, Dhaka", bloodGroup: "O+", dob: "1995-05-15" },
          },
        );
        assertStatus(res, 200);
        assert(res.data.address === "123 E2E Street, Dhaka", "address not updated");
        assert(res.data.bloodGroup === "O+", "bloodGroup not updated");
        assert(res.data.dob === "1995-05-15", "dob not updated");
        return "HTTP 200";
      });

      await step("3.3 Patient PATCH /api/me photoUrl then null", async () => {
        assert(patientUserId, "skipped: patient not registered");
        const setRes = await api<{ photoUrl: string | null }>("PATCH", "/me", {
          token: tokens.patient,
          json: { photoUrl: "https://example.com/e2e-avatar.png" },
        });
        assertStatus(setRes, 200);
        assert(setRes.data.photoUrl === "https://example.com/e2e-avatar.png", "photoUrl not set");

        const clearRes = await api<{ photoUrl: string | null }>("PATCH", "/me", {
          token: tokens.patient,
          json: { photoUrl: null },
        });
        assertStatus(clearRes, 200);
        assert(clearRes.data.photoUrl === null, "photoUrl not cleared");
        return "HTTP 200/200";
      });

      await step("3.4 Patient booking + duplicate check + mine + detail", async () => {
        assert(patientId, "skipped: patient not registered");
        assert(demoDoctors.length > 0, "skipped: no demo doctors");

        const now = new Date();
        const window = bookingWindow(now);
        let pickedDoctorId: string | undefined;
        let pickedDate: string | undefined;

        for (const doc of demoDoctors) {
          const detailRes = await api<DoctorDetail>("GET", `/doctors/${doc.id}`);
          if (detailRes.status !== 200) continue;
          const scheduleWeekdays = new Set(detailRes.data.schedules.map((s) => s.weekday));
          const computedDates = window.filter((d) => scheduleWeekdays.has(weekdayOf(d)));
          const openSet = new Set(detailRes.data.availability.filter((a) => a.open).map((a) => a.date));
          const candidate = computedDates.find((d) => openSet.has(d));
          if (candidate) {
            pickedDoctorId = doc.id;
            pickedDate = candidate;
            break;
          }
        }
        assert(pickedDoctorId && pickedDate, "no demo doctor has an open slot in 7-day window");

        const bookRes = await api<{ id: string; serialNo: number; date: string }>("POST", "/appointments", {
          token: tokens.patient,
          json: { doctorId: pickedDoctorId, date: pickedDate, type: "consultation" },
        });
        assertStatus(bookRes, 201);
        assert(typeof bookRes.data.id === "string" && bookRes.data.serialNo >= 1, "missing id or serialNo");
        demoDoctorId = pickedDoctorId;
        demoBookingId = bookRes.data.id;
        demoBookingDate = bookRes.data.date;

        const dupRes = await api<ErrorBody>("POST", "/appointments", {
          token: tokens.patient,
          json: { doctorId: pickedDoctorId, date: pickedDate, type: "consultation" },
        });
        assertStatus(dupRes, 409);
        assert(dupRes.data?.error?.code === "already_booked", `expected already_booked, got ${shortErrorCode(dupRes.data)}`);

        const mineRes = await api<{ id: string }[]>("GET", "/appointments/mine", { token: tokens.patient });
        assertStatus(mineRes, 200);
        assert(mineRes.data.some((a) => a.id === demoBookingId), "booking missing from /appointments/mine");

        const oneRes = await api<{ id: string; status: string }>("GET", `/appointments/${demoBookingId}`, {
          token: tokens.patient,
        });
        assertStatus(oneRes, 200);
        assert(oneRes.data.id === demoBookingId && oneRes.data.status === "booked", "unexpected appointment detail");
        return `HTTP 201/409/200/200 (serial=${bookRes.data.serialNo})`;
      });

      await step("3.5 Patient second booking + cancel", async () => {
        assert(patientId, "skipped: patient not registered");
        assert(demoDoctors.length > 0, "skipped: no demo doctors");

        const now = new Date();
        const today = dhakaToday(now);
        const window = bookingWindow(now);
        let cancelDocId: string | undefined;
        let cancelDate: string | undefined;

        for (const doc of demoDoctors) {
          const detailRes = await api<DoctorDetail>("GET", `/doctors/${doc.id}`);
          if (detailRes.status !== 200) continue;
          const scheduleWeekdays = new Set(detailRes.data.schedules.map((s) => s.weekday));
          const computedDates = window.filter((d) => scheduleWeekdays.has(weekdayOf(d)));
          const openSet = new Set(detailRes.data.availability.filter((a) => a.open).map((a) => a.date));
          // Cancel requires date > dhakaToday; avoid colliding with Booking 1 if same doctor.
          const candidate = computedDates.find(
            (d) => d > today && openSet.has(d) && !(d === demoBookingDate && doc.id === demoDoctorId),
          );
          if (candidate) {
            cancelDocId = doc.id;
            cancelDate = candidate;
            break;
          }
        }
        assert(cancelDocId && cancelDate, "no future open slot found for cancellable appointment");

        const bookRes = await api<{ id: string }>("POST", "/appointments", {
          token: tokens.patient,
          json: { doctorId: cancelDocId, date: cancelDate, type: "consultation" },
        });
        if (bookRes.status === 409 && shortErrorCode(bookRes.data) === "already_booked") {
          throw new Error("already_booked collision while finding second appointment");
        }
        assertStatus(bookRes, 201);

        const cancelRes = await api<{ id: string; status: string }>(
          "POST",
          `/appointments/${bookRes.data.id}/cancel`,
          { token: tokens.patient },
        );
        assertStatus(cancelRes, 200);
        assert(cancelRes.data.status === "cancelled", `expected cancelled, got ${cancelRes.data.status}`);
        return "HTTP 201/200 (cancelled)";
      });

      await step("3.6 Patient records upload + mine + signed url + delete", async () => {
        assert(patientId, "skipped: patient not registered");
        const pdf = buildMinimalPdf();
        const form = new FormData();
        form.append("file", new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), "e2e-record.pdf");
        form.append("category", "blood_test");
        form.append("title", "E2E Blood Test Report");
        form.append("testDate", dhakaToday(new Date()));
        form.append("facility", "E2E Lab");

        const upRes = await api<{ id: string }>("POST", "/records", { token: tokens.patient, form });
        assertStatus(upRes, 201);
        const recId = upRes.data.id;

        const mineRes = await api<{ id: string }[]>("GET", "/records/mine", { token: tokens.patient });
        assertStatus(mineRes, 200);
        assert(mineRes.data.some((r) => r.id === recId), "uploaded record missing from /records/mine");

        const urlRes = await api<{ url: string; expiresIn: number }>("GET", `/records/${recId}/url`, {
          token: tokens.patient,
        });
        assertStatus(urlRes, 200);
        assert(typeof urlRes.data.url === "string" && urlRes.data.url.length > 0, "missing signed url");

        const dlStatus = await fetchSignedUrlStatus(urlRes.data.url);
        assert(dlStatus === 200, `signed url fetch returned HTTP ${dlStatus}`);

        const delRes = await api("DELETE", `/records/${recId}`, { token: tokens.patient });
        assertStatus(delRes, 204);
        return "HTTP 201/200/200/200/204";
      });

      await step("3.7 Patient lab order + mine", async () => {
        assert(patientId && firstLabTest, "skipped: missing patient or lab test");
        const res = await api<{ id: string; status: string }>("POST", "/lab-orders", {
          token: tokens.patient,
          json: { testCodes: [firstLabTest.code] },
        });
        assertStatus(res, 201);
        assert(res.data.status === "pending", "expected pending lab order");
        labOrderId = res.data.id;

        const mine = await api<{ id: string }[]>("GET", "/lab-orders/mine", { token: tokens.patient });
        assertStatus(mine, 200);
        assert(mine.data.some((o) => o.id === labOrderId), "lab order missing from /lab-orders/mine");
        return "HTTP 201/200";
      });

      await step("3.8 Patient site review create + mine + delete", async () => {
        assert(patientUserId, "skipped: patient not registered");
        const createRes = await api<{ id: string }>("POST", "/site-reviews", {
          token: tokens.patient,
          json: { rating: 5, text: "E2E smoke test review — prompt and helpful." },
        });
        assertStatus(createRes, 201);
        const reviewId = createRes.data.id;

        const mineRes = await api<{ id: string }[]>("GET", "/site-reviews/mine", { token: tokens.patient });
        assertStatus(mineRes, 200);
        assert(mineRes.data.some((r) => r.id === reviewId), "review missing from /site-reviews/mine");

        const delRes = await api("DELETE", `/site-reviews/${reviewId}`, { token: tokens.patient });
        assertStatus(delRes, 204);
        return "HTTP 201/200/204";
      });

      // 4. Doctor flow
      let doctorId: string | undefined;
      let doctorDocId: string | undefined;

      await step("4.1 Doctor POST /api/auth/register (draft)", async () => {
        const res = await api<{ id: string; role: string; doctorId?: string; doctorStatus?: string }>(
          "POST",
          "/auth/register",
          { token: tokens.doctor, json: { role: "doctor", name: "Dr. E2E Doctor", phone: "01700000002" } },
        );
        assertStatus(res, 201);
        assert(res.data.role === "doctor" && res.data.doctorStatus === "draft" && res.data.doctorId, "invalid doctor registration");
        doctorId = res.data.doctorId;
        return "HTTP 201 (draft)";
      });

      await step("4.2 Doctor profile + 7-day schedules + document upload", async () => {
        assert(doctorId && depts.length > 0, "skipped: missing doctor or departments");
        const bmdcRegNo = `E2E-${String(ts).slice(-10)}`;
        const profRes = await api<{ bmdcRegNo: string }>("PUT", "/doctor/me/profile", {
          token: tokens.doctor,
          json: {
            departmentId: depts[0].id,
            specialty: "General Medicine",
            degrees: "MBBS, FCPS",
            bmdcRegNo,
            experienceYears: 7,
            consultationFee: 800,
            reportReviewFee: 400,
            bio: "E2E smoke test doctor profile.",
          },
        });
        assertStatus(profRes, 200);
        assert(profRes.data.bmdcRegNo === bmdcRegNo, "bmdcRegNo mismatch");

        const schedulesPayload = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
          weekday,
          startTime: "00:00",
          endTime: "23:59",
          maxPatients: 20,
          avgMinutes: 10,
        }));
        const schedRes = await api<{ weekday: number }[]>("PUT", "/doctor/me/schedules", {
          token: tokens.doctor,
          json: schedulesPayload,
        });
        assertStatus(schedRes, 200);
        assert(Array.isArray(schedRes.data) && schedRes.data.length === 7, "expected 7 schedules");

        const pdf = buildMinimalPdf();
        const form = new FormData();
        form.append("file", new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), "e2e-cert.pdf");
        form.append("label", "BMDC Certificate");
        const docRes = await api<{ id: string }>("POST", "/doctor/me/documents", { token: tokens.doctor, form });
        assertStatus(docRes, 201);
        doctorDocId = docRes.data.id;
        return "HTTP 200/200/201";
      });

      await step("4.3 Doctor POST /api/doctor/me/submit -> pending", async () => {
        assert(doctorId && doctorDocId, "skipped: doctor setup incomplete");
        const res = await api<{ status: string; missing: string[] }>("POST", "/doctor/me/submit", {
          token: tokens.doctor,
        });
        assertStatus(res, 200);
        assert(res.data.status === "pending", `expected pending, got ${res.data.status}`);
        assert(Array.isArray(res.data.missing) && res.data.missing.length === 0, "expected empty missing array");
        return "HTTP 200 (pending)";
      });

      // 5. Admin flow
      let adminReady = false;

      await step("5.1 Admin register + promoteToAdmin", async () => {
        const reg = await api<{ id: string }>("POST", "/auth/register", {
          token: tokens.admin,
          json: { role: "patient", name: "E2E Admin" },
        });
        assertStatus(reg, 201);
        // The smoke test made this account itself, so its email counts as verified.
        const promoted = await promoteToAdmin(db, emails.admin, async () => true);
        assert(promoted === "promoted", `promoteToAdmin returned ${promoted}`);
        adminReady = true;
        return "HTTP 201 + promoted";
      });

      await step("5.2 Admin GET /api/admin/stats", async () => {
        assert(adminReady, "skipped: admin not ready");
        const res = await api<{ doctors: { pending: number }; patients: { total: number } }>("GET", "/admin/stats", {
          token: tokens.admin,
        });
        assertStatus(res, 200);
        assert(typeof res.data.doctors?.pending === "number" && res.data.doctors.pending >= 1, "expected pending >= 1");
        return `HTTP 200 (pending=${res.data.doctors.pending})`;
      });

      await step("5.3 Admin doctor list + detail + document signed url", async () => {
        assert(adminReady && doctorId && doctorDocId, "skipped: missing admin or doctor");
        const listRes = await api<{ id: string }[]>("GET", "/admin/doctors?status=pending", { token: tokens.admin });
        assertStatus(listRes, 200);
        assert(listRes.data.some((d) => d.id === doctorId), "e2e doctor missing from pending list");

        const detailRes = await api<{ id: string; status: string }>("GET", `/admin/doctors/${doctorId}`, {
          token: tokens.admin,
        });
        assertStatus(detailRes, 200);
        assert(detailRes.data.status === "pending", "expected pending status");

        const urlRes = await api<{ url: string }>(
          "GET",
          `/admin/doctors/${doctorId}/documents/${doctorDocId}/url`,
          { token: tokens.admin },
        );
        assertStatus(urlRes, 200);
        assert(typeof urlRes.data.url === "string" && urlRes.data.url.length > 0, "missing signed url");
        const dlStatus = await fetchSignedUrlStatus(urlRes.data.url);
        assert(dlStatus === 200, `document signed url fetch returned HTTP ${dlStatus}`);
        return "HTTP 200/200/200/200";
      });

      await step("5.4 Admin approve doctor", async () => {
        assert(adminReady && doctorId, "skipped: missing admin or doctor");
        const res = await api<{ status: string }>("POST", `/admin/doctors/${doctorId}/approve`, {
          token: tokens.admin,
        });
        assertStatus(res, 200);
        assert(res.data.status === "approved", `expected approved, got ${res.data.status}`);
        return "HTTP 200 (approved)";
      });

      await step("5.5 Admin lab orders + upload report + verify completed", async () => {
        assert(adminReady && labOrderId, "skipped: missing admin or lab order");
        const listRes = await api<{ id: string }[]>("GET", "/admin/lab-orders?status=pending", {
          token: tokens.admin,
        });
        assertStatus(listRes, 200);
        assert(listRes.data.some((o) => o.id === labOrderId), "lab order missing from pending list");

        // Lab staff take payment before the report can be uploaded.
        const payRes = await api("POST", `/admin/lab-orders/${labOrderId}/payment`, {
          token: tokens.admin,
          json: { method: "cash" },
        });
        assertStatus(payRes, 200);

        const pdf = buildMinimalPdf();
        const form = new FormData();
        form.append("file", new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), "e2e-lab-report.pdf");
        form.append("category", "blood_test");
        form.append("title", "E2E Lab Report");
        form.append("testDate", dhakaToday(new Date()));

        const upRes = await api<{ id: string; source: string }>("POST", `/admin/lab-orders/${labOrderId}/report`, {
          token: tokens.admin,
          form,
        });
        assertStatus(upRes, 201);
        assert(upRes.data.source === "hospital", "expected hospital source");

        const doneRes = await api<{ id: string; status: string; reportRecordId: string | null }[]>(
          "GET",
          "/admin/lab-orders?status=completed",
          { token: tokens.admin },
        );
        assertStatus(doneRes, 200);
        const found = doneRes.data.find((o) => o.id === labOrderId);
        assert(found && found.status === "completed" && found.reportRecordId === upRes.data.id, "order not completed");
        return "HTTP 200/201/200 (completed)";
      });

      await step("5.6 Admin patient lookup + direct record upload", async () => {
        assert(adminReady && patientId && patientCode, "skipped: missing admin or patient");
        const lookup = await api<{ id: string; patientCode: string }>(
          "GET",
          `/admin/patients/lookup?code=${encodeURIComponent(patientCode)}`,
          { token: tokens.admin },
        );
        assertStatus(lookup, 200);
        assert(lookup.data.id === patientId && lookup.data.patientCode === patientCode, "lookup mismatch");

        const pdf = buildMinimalPdf();
        const form = new FormData();
        form.append("file", new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), "e2e-direct-record.pdf");
        form.append("patientId", patientId);
        form.append("category", "other");
        form.append("title", "E2E Direct Hospital Record");
        form.append("testDate", dhakaToday(new Date()));

        const upRes = await api<{ id: string; source: string }>("POST", "/admin/records", {
          token: tokens.admin,
          form,
        });
        assertStatus(upRes, 201);
        assert(upRes.data.source === "hospital", "expected hospital source");
        return "HTTP 200/201";
      });

      await step("5.7 Admin user search + disable + 403 account_disabled + reactivate", async () => {
        assert(adminReady && patientUserId, "skipped: missing admin or patient user");
        const searchRes = await api<{ id: string; isActive: boolean }[]>(
          "GET",
          `/admin/users?q=${encodeURIComponent(`e2e-patient-${ts}`)}`,
          { token: tokens.admin },
        );
        assertStatus(searchRes, 200);
        assert(searchRes.data.some((u) => u.id === patientUserId), "patient user missing from search");

        const disableRes = await api<{ isActive: boolean }>("PATCH", `/admin/users/${patientUserId}`, {
          token: tokens.admin,
          json: { isActive: false },
        });
        assertStatus(disableRes, 200);
        assert(disableRes.data.isActive === false, "expected isActive=false");

        try {
          const meDisabled = await api<ErrorBody>("GET", "/me", { token: tokens.patient });
          assertStatus(meDisabled, 403);
          assert(meDisabled.data?.error?.code === "account_disabled", `got ${shortErrorCode(meDisabled.data)}`);
        } finally {
          await api("PATCH", `/admin/users/${patientUserId}`, {
            token: tokens.admin,
            json: { isActive: true },
          });
        }

        const meRestored = await api("GET", "/me", { token: tokens.patient });
        assertStatus(meRestored, 200);
        return "HTTP 200/200/403/200";
      });

      await step("5.8 Admin GET /api/admin/appointments?date=", async () => {
        assert(adminReady && demoBookingId && demoBookingDate, "skipped: missing admin or demo booking");
        const res = await api<{ id: string }[]>("GET", `/admin/appointments?date=${demoBookingDate}`, {
          token: tokens.admin,
        });
        assertStatus(res, 200);
        assert(res.data.some((a) => a.id === demoBookingId), "demo booking missing from /admin/appointments");
        return "HTTP 200";
      });

      await step("5.9 Admin POST + PATCH /api/admin/departments", async () => {
        assert(adminReady, "skipped: admin not ready");
        const createRes = await api<DeptDto>("POST", "/admin/departments", {
          token: tokens.admin,
          json: { name: e2eDeptNames[0] },
        });
        assertStatus(createRes, 201);
        e2eDeptId = createRes.data.id;

        const patchRes = await api<DeptDto>("PATCH", `/admin/departments/${e2eDeptId}`, {
          token: tokens.admin,
          json: { name: e2eDeptNames[1] },
        });
        assertStatus(patchRes, 200);
        assert(patchRes.data.name === e2eDeptNames[1], "department name not updated");
        return "HTTP 201/200";
      });

      // 6. Doctor day flow
      await step("6.1 Doctor day flow (book approved e2e doctor -> day -> complete -> patient sees completed)", async () => {
        assert(patientId && doctorId, "skipped: missing patient or e2e doctor");
        const docDetail = await api<DoctorDetail>("GET", `/doctors/${doctorId}`);
        assertStatus(docDetail, 200);
        const openDay = docDetail.data.availability.find((a) => a.open);
        assert(openDay, "e2e doctor has no open availability");

        const bookRes = await api<{ id: string }>("POST", "/appointments", {
          token: tokens.patient,
          json: { doctorId, date: openDay.date, type: "consultation" },
        });
        assertStatus(bookRes, 201);
        const apptId = bookRes.data.id;

        const dayRes = await api<{ date: string; items: { id: string }[] }>(
          "GET",
          `/doctor/me/day?date=${openDay.date}`,
          { token: tokens.doctor },
        );
        assertStatus(dayRes, 200);
        assert(dayRes.data.items.some((a) => a.id === apptId), "appointment missing from /doctor/me/day");

        const completeRes = await api<{ id: string; status: string }>(
          "POST",
          `/doctor/appointments/${apptId}/complete`,
          { token: tokens.doctor },
        );
        assertStatus(completeRes, 200);
        assert(completeRes.data.status === "completed", `expected completed, got ${completeRes.data.status}`);

        const patientView = await api<{ id: string; status: string }>("GET", `/appointments/${apptId}`, {
          token: tokens.patient,
        });
        assertStatus(patientView, 200);
        assert(patientView.data.status === "completed", "patient did not see status=completed");
        return "HTTP 200/201/200/200/200";
      });
    }
  } finally {
    // Cleanup in FK-safe order
    const counts: Record<string, number> = {
      cloudinary_files: 0,
      appointment_records: 0,
      medical_records: 0,
      lab_orders: 0,
      appointments: 0,
      doctor_documents: 0,
      doctor_schedules: 0,
      doctors: 0,
      site_reviews: 0,
      patients: 0,
      users: 0,
      departments: 0,
      firebase_users: 0,
    };

    try {
      const emailList = Object.values(emails);
      const userRows = await db
        .select({ id: users.id })
        .from(users)
        .where(
          createdUids.length > 0
            ? or(inArray(users.firebaseUid, createdUids), inArray(users.email, emailList))
            : inArray(users.email, emailList),
        );
      const e2eUserIds = userRows.map((u) => u.id);

      const patientRows =
        e2eUserIds.length > 0
          ? await db.select({ id: patients.id }).from(patients).where(inArray(patients.accountUserId, e2eUserIds))
          : [];
      const e2ePatientIds = patientRows.map((p) => p.id);

      const doctorRows =
        e2eUserIds.length > 0
          ? await db.select({ id: doctors.id }).from(doctors).where(inArray(doctors.userId, e2eUserIds))
          : [];
      const e2eDoctorIds = doctorRows.map((d) => d.id);

      const recordConds = [
        ...(e2ePatientIds.length > 0 ? [inArray(medicalRecords.patientId, e2ePatientIds)] : []),
        ...(e2eUserIds.length > 0 ? [inArray(medicalRecords.uploadedByUserId, e2eUserIds)] : []),
        ...(e2eDoctorIds.length > 0 ? [inArray(medicalRecords.relatedDoctorId, e2eDoctorIds)] : []),
      ];
      const recordRows =
        recordConds.length > 0
          ? await db
              .select({ id: medicalRecords.id, fileKey: medicalRecords.fileKey })
              .from(medicalRecords)
              .where(or(...recordConds))
          : [];
      const e2eRecordIds = recordRows.map((r) => r.id);

      const apptConds = [
        ...(e2ePatientIds.length > 0 ? [inArray(appointments.patientId, e2ePatientIds)] : []),
        ...(e2eDoctorIds.length > 0 ? [inArray(appointments.doctorId, e2eDoctorIds)] : []),
        ...(e2eUserIds.length > 0 ? [inArray(appointments.bookedByUserId, e2eUserIds)] : []),
      ];
      const apptRows =
        apptConds.length > 0
          ? await db.select({ id: appointments.id }).from(appointments).where(or(...apptConds))
          : [];
      const e2eApptIds = apptRows.map((a) => a.id);

      const docRows =
        e2eDoctorIds.length > 0
          ? await db
              .select({ id: doctorDocuments.id, fileKey: doctorDocuments.fileKey })
              .from(doctorDocuments)
              .where(inArray(doctorDocuments.doctorId, e2eDoctorIds))
          : [];

      // Remove Cloudinary files for medical_records and doctor_documents
      for (const key of [...recordRows.map((r) => r.fileKey), ...docRows.map((d) => d.fileKey)]) {
        try {
          await storage.remove(key);
          counts.cloudinary_files += 1;
        } catch {
          // continue cleanup
        }
      }

      // 1. appointment_records
      const apptRecConds = [
        ...(e2eApptIds.length > 0 ? [inArray(appointmentRecords.appointmentId, e2eApptIds)] : []),
        ...(e2eRecordIds.length > 0 ? [inArray(appointmentRecords.recordId, e2eRecordIds)] : []),
      ];
      if (apptRecConds.length > 0) {
        const deleted = await db
          .delete(appointmentRecords)
          .where(or(...apptRecConds))
          .returning({ appointmentId: appointmentRecords.appointmentId });
        counts.appointment_records = deleted.length;
      }

      // 2. medical_records
      if (e2eRecordIds.length > 0) {
        const deleted = await db
          .delete(medicalRecords)
          .where(inArray(medicalRecords.id, e2eRecordIds))
          .returning({ id: medicalRecords.id });
        counts.medical_records = deleted.length;
      }

      // 3. lab_orders
      if (e2ePatientIds.length > 0) {
        const deleted = await db
          .delete(labOrders)
          .where(inArray(labOrders.patientId, e2ePatientIds))
          .returning({ id: labOrders.id });
        counts.lab_orders = deleted.length;
      }

      // 4. appointments
      if (e2eApptIds.length > 0) {
        const deleted = await db
          .delete(appointments)
          .where(inArray(appointments.id, e2eApptIds))
          .returning({ id: appointments.id });
        counts.appointments = deleted.length;
      }

      // 5. doctor_documents
      if (e2eDoctorIds.length > 0) {
        const deleted = await db
          .delete(doctorDocuments)
          .where(inArray(doctorDocuments.doctorId, e2eDoctorIds))
          .returning({ id: doctorDocuments.id });
        counts.doctor_documents = deleted.length;
      }

      // 6. doctor_schedules
      if (e2eDoctorIds.length > 0) {
        const deleted = await db
          .delete(doctorSchedules)
          .where(inArray(doctorSchedules.doctorId, e2eDoctorIds))
          .returning({ id: doctorSchedules.id });
        counts.doctor_schedules = deleted.length;
      }

      // 7. doctors
      if (e2eDoctorIds.length > 0) {
        const deleted = await db
          .delete(doctors)
          .where(inArray(doctors.id, e2eDoctorIds))
          .returning({ id: doctors.id });
        counts.doctors = deleted.length;
      }

      // 8. site_reviews
      if (e2eUserIds.length > 0) {
        const deleted = await db
          .delete(siteReviews)
          .where(inArray(siteReviews.userId, e2eUserIds))
          .returning({ id: siteReviews.id });
        counts.site_reviews = deleted.length;
      }

      // 9. patients
      if (e2ePatientIds.length > 0) {
        const deleted = await db
          .delete(patients)
          .where(inArray(patients.id, e2ePatientIds))
          .returning({ id: patients.id });
        counts.patients = deleted.length;
      }

      // 10. users
      if (e2eUserIds.length > 0) {
        const deleted = await db
          .delete(users)
          .where(inArray(users.id, e2eUserIds))
          .returning({ id: users.id });
        counts.users = deleted.length;
      }

      // 11. e2e department
      const deptConds = [
        ...(e2eDeptId ? [eq(departments.id, e2eDeptId)] : []),
        inArray(departments.name, e2eDeptNames),
      ];
      const deletedDepts = await db
        .delete(departments)
        .where(or(...deptConds))
        .returning({ id: departments.id });
      counts.departments = deletedDepts.length;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "db_cleanup_error";
      console.error(`DB cleanup error: ${sanitizeMessage(msg)}`);
      process.exitCode = 1;
    }

    // Delete Firebase users
    for (const uid of createdUids) {
      try {
        await adminAuth.deleteUser(uid);
        counts.firebase_users += 1;
      } catch {
        process.exitCode = 1;
      }
    }

    await pool.end().catch(() => undefined);

    console.log("\n=== Cleanup Summary ===");
    for (const [key, value] of Object.entries(counts)) {
      console.log(`  ${key.padEnd(22)} ${value}`);
    }
  }

  console.log("\n=== E2E Smoke Test Summary ===");
  const nameWidth = Math.max(10, ...results.map((r) => r.name.length));
  console.log(`${"Step".padEnd(nameWidth)} | Result | Detail`);
  console.log(`${"-".repeat(nameWidth)}-+-${"-".repeat(6)}-+-------`);
  for (const r of results) {
    console.log(`${r.name.padEnd(nameWidth)} | ${r.ok ? "PASS  " : "FAIL  "} | ${r.detail}`);
  }
  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;
  console.log(`\nTotal: ${results.length}, Passed: ${passed}, Failed: ${failed}`);

  if (setupError || failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  const msg = err instanceof Error ? err.message : "fatal_error";
  console.error(sanitizeMessage(msg));
  process.exit(1);
});
