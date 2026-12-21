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
npm run seed:doctors --prefix server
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

## Deploying to Vercel

Client and server deploy as two Vercel projects from this one repository.

1. **Database.** Run migrations against Neon from your machine first: `npm run db:migrate --prefix server`. In Vercel, use Neon's **pooled** connection string (host contains `-pooler`).
2. **Server project.** Import the repo, set **Root Directory** to `server`, framework preset **Other**. `server/vercel.json` type-checks on build and sends every request to `server/api/index.ts`. Environment variables:
   - `DATABASE_URL`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
   - `CLIENT_ORIGIN` = the client's Vercel URL (comma-separate several, e.g. a custom domain too)
   - `TRUST_PROXY=1`, `RATE_LIMIT=true`, `REQUIRE_EMAIL_VERIFICATION` as wanted
   - In Project Settings → Functions, pick the region closest to your Neon database.
3. **Client project.** Import the same repo again, **Root Directory** `client`, preset **Vite**. `client/vercel.json` sends every path to `index.html` so page refreshes work. Environment variables: every `VITE_*` key from `client/.env.example`, with `VITE_API_URL` = the server's Vercel URL (no `/api`).
4. **Firebase.** Console → Authentication → Settings → Authorized domains: add the client's Vercel domain.
5. **Check.** Open `https://<server>/api/health` (expects `{"ok":true}`), then sign in on the client.

Limits on Vercel: uploads are capped at 4 MB (Vercel accepts at most 4.5 MB per request), and rate limits are counted per running instance, so they are looser than on a single server.

## API overview

All routes are under `/api`. Every route needs a Firebase ID token in `Authorization: Bearer <token>`, except health, departments, doctor browsing, the lab test catalog and reading site reviews. Errors look like `{ "error": { "code", "message", "details"? } }`.

- Health: `GET /health`
- Auth and users: `POST /auth/register`, `GET /me`, `PATCH /me` (profile photo URL, https only)
- Patients: `GET|PUT /patients/me` (includes `address`)
- Departments: `GET /departments`, admin `POST /admin/departments`, `PATCH /admin/departments/:id`
- Doctors (public): `GET /doctors`, `GET /doctors/:id`
- Doctor self-service: `GET|PUT /doctor/me/profile`, `PUT /doctor/me/schedules`, `POST /doctor/me/documents`, `DELETE /doctor/me/documents/:id`, `POST /doctor/me/submit`
- Appointments: `POST /appointments`, `GET /appointments/mine`, `GET /appointments/:id`, `POST /appointments/:id/cancel`, `GET /doctor/me/day`, `POST /doctor/appointments/:id/complete`
- Records: `POST /records`, `GET /records/mine`, `GET /records/:id/url`, `DELETE /records/:id`
- Lab: `GET /lab-tests` (public), `POST /lab-orders`, `GET /lab-orders/mine`
- Site reviews: `GET /site-reviews` (public), `GET /site-reviews/mine`, `POST /site-reviews`, `DELETE /site-reviews/:id` (owner or admin)
- Admin: `GET /admin/stats`, `GET /admin/users`, `PATCH /admin/users/:id`, `GET /admin/appointments`, `GET /admin/doctors`, `GET /admin/doctors/:id`, `GET /admin/doctors/:id/documents/:docId/url`, `POST /admin/doctors/:id/{approve,reject,suspend,reinstate}`, `GET /admin/lab-orders`, `POST /admin/lab-orders/:id/report`, `GET /admin/patients/lookup`, `POST /admin/records`
