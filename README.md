# Hospital Management System

A hospital appointment platform with three roles: patients, doctors and admins.

- **Patients** search doctors, book a serial within the next 7 days (consultation or report review), attach their medical records, manage their records library and profile, and order lab tests.
- **Doctors** register, complete their profile and documents, wait for admin approval, and see their patient list for each day.
- **Admins** approve doctors, see hospital stats, and upload lab reports to a patient's records.

## Project layout

```
client/    React 18 + Vite + Tailwind v4 / daisyUI, Firebase Auth, React Query
server/    TypeScript, Express 5, PostgreSQL (Drizzle ORM), Firebase Admin, Cloudinary
scripts/   Root helper scripts
```

## Requirements

- Node 24 (20 or later works)
- A PostgreSQL database (Neon is used in production)
- A Firebase project (Authentication) with a service account for the server
- A Cloudinary account for private file storage

## Setup

```bash
npm run install:all          # installs server and client dependencies
cp server/.env.example server/.env
cp client/.env.example client/.env.local
```

Fill in both env files. The server refuses to start and names any missing key.

Then prepare the database:

```bash
npm run db:migrate --prefix server
npm run seed:departments --prefix server
```

Promote your own account to admin after signing up once in the app:

```bash
npm run make-admin --prefix server -- you@example.com
```

## Running

| Command | What it does |
|---|---|
| `npm run dev` | Starts the server (port 3000) and the client (port 5173) together |
| `npm run dev:server` / `npm run dev:client` | Starts one of them |
| `npm test` | Runs the server test suite against an embedded PostgreSQL (no setup needed) |
| `npm run build` | Builds the server and the client |
| `npm start` | Starts the built server |

## Migrating data from the old MongoDB app

```bash
npm run migrate:mongo --prefix server -- --dry-run
```

Needs the legacy Atlas credentials (`DB_User`, `DB_Pass`) and `DATABASE_URL` in `server/.env`. `--dry-run` reports what would be imported without writing. `--force` allows importing into a database that already has users.

## API overview

All routes are under `/api`. Every route needs a Firebase ID token in `Authorization: Bearer <token>`, except health, departments, doctor browsing, the lab test catalog and reading site reviews. Errors look like `{ "error": { "code", "message", "details"? } }`.

- Health: `GET /health`
- Auth and users: `POST /auth/register`, `GET /me`
- Patients: `GET|PUT /patients/me`
- Departments: `GET /departments`, admin `POST /admin/departments`, `PATCH /admin/departments/:id`
- Doctors (public): `GET /doctors`, `GET /doctors/:id`
- Doctor self-service: `GET|PUT /doctor/me/profile`, `PUT /doctor/me/schedules`, `POST /doctor/me/documents`, `DELETE /doctor/me/documents/:id`, `POST /doctor/me/submit`
- Appointments: `POST /appointments`, `GET /appointments/mine`, `GET /appointments/:id`, `POST /appointments/:id/cancel`, `GET /doctor/me/day`, `POST /doctor/appointments/:id/complete`
- Records: `POST /records`, `GET /records/mine`, `GET /records/:id/url`, `DELETE /records/:id`
- Lab: `GET /lab-tests` (public), `POST /lab-orders`, `GET /lab-orders/mine`
- Site reviews: `GET /site-reviews` (public), `GET /site-reviews/mine`, `POST /site-reviews`, `DELETE /site-reviews/:id` (owner or admin)
- Admin: `GET /admin/stats`, `GET /admin/users`, `PATCH /admin/users/:id`, `GET /admin/appointments`, `GET /admin/doctors`, `GET /admin/doctors/:id`, `GET /admin/doctors/:id/documents/:docId/url`, `POST /admin/doctors/:id/{approve,reject,suspend,reinstate}`, `GET /admin/lab-orders`, `POST /admin/lab-orders/:id/report`, `GET /admin/patients/lookup`, `POST /admin/records`
