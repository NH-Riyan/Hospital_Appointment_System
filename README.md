# MediCare: Hospital Management System

A hospital web app where patients book doctor serials and lab tests, doctors run their daily queue, and the hospital team manages everything from one dashboard. Works on phone, tablet and desktop; patients can switch the interface to Bangla.

## Roles

| Role | What they can do |
|---|---|
| **Patient** | Find doctors, book a serial for the next 7 days, add family members and book for them, order lab tests, view prescriptions and lab reports, keep a records library |
| **Doctor** | Register and wait for admin approval, set the weekly schedule and days off, see the daily patient queue, write prescriptions, order lab tests, see practice stats |
| **Assistant** | Works for up to 3 doctors; checks patients in, calls the next serial, skips or sends back to waiting |
| **Lab staff** | Collects lab payments and uploads lab reports to the patient's records |
| **Admin** | Approves doctors and their profile changes, manages users, staff, departments and the lab test catalog, sees appointments, analytics and the audit log |

## Features

- **Booking:** serial numbers within a doctor's sitting hours, consultation or report review, a waitlist when a day is full, and a notice when the patient's turn is near.
- **Symptom helper:** suggests a department from symptoms and warns when it looks like an emergency.
- **Family profiles:** one account books for parents, children or a spouse.
- **Prescriptions:** medicines with dose and duration, with a check against the patient's allergies, plus lab tests ordered straight from the prescription.
- **Lab:** order, pay, get the report; paid orders are final.
- **Reminders and notifications** for visits and follow-ups.
- **Bangla:** patients can switch the language, digits and dates included.

## Security

- Sign-in with Firebase Auth; the server checks the token and the role on every protected route.
- Admin accounts cannot be created from the app, only with a server script.
- Medical files are stored privately on Cloudinary and opened through short-lived signed links.
- Uploads accept only PDF, JPEG and PNG up to 4 MB, and the file's real content is checked, not just its name.
- Rate limits on the API, sign-up and uploads; security headers with Helmet; CORS limited to the client's address.
- Input is validated with zod; every sensitive admin, staff and doctor action is written to an audit log.

## Tests

459 automated tests in 46 files cover booking, queue, prescriptions, lab orders and payments, family profiles, roles and permissions, uploads and security. They run against an embedded PostgreSQL, so no setup is needed:

```bash
npm test
```

## Run it locally

Requirements: Node 20 or later, a PostgreSQL database (such as Neon), a Firebase project and a Cloudinary account.

```bash
npm run install:all
cp server/.env.example server/.env
cp client/.env.example client/.env.local
```

Fill in both env files, then prepare the database:

```bash
npm run db:migrate --prefix server
npm run seed:departments --prefix server
npm run seed:doctors --prefix server
npm run dev                  # server on port 3000, client on port 5173
```

### Making the first admin

The app has no admin sign-up. To make yourself admin:

1. Sign up in the app as a normal user and verify your email.
2. Run:

   ```bash
   npm run make-admin --prefix server -- you@example.com
   ```

3. Sign in again. You are now the admin, and you can create lab staff and assistant accounts from the dashboard.

### Demo data (optional)

```bash
npm run seed:patients --prefix server     # 10 demo patients with family, visits and today's queue
npm run seed:lab-orders --prefix server   # needs a lab staff account first
npm run demo-login --prefix server -- dr.tariqul-islam@demo.medicare.test
```

Demo accounts use `@demo.medicare.test` emails, which receive no mail. `demo-login` asks for a password in the terminal and gives that account (or a staff or assistant account you created with a demo email) a working sign-in.

## Deploying

Client and server deploy as two Vercel projects from this repository (root directories `client` and `server`). Run the migrations against the database first, set the environment variables from both `.env.example` files, set `CLIENT_ORIGIN` on the server to the client's address, and add the client's domain to Firebase's authorized domains. Uploads are capped at 4 MB on Vercel.

## Tech stack

- **Client:** React 18, Vite, Tailwind CSS v4 with daisyUI, React Query, Firebase Auth
- **Server:** TypeScript, Express 5, PostgreSQL with Drizzle ORM, zod, Cloudinary, Vitest
