import { config, type Config } from "./config";
import { createDb } from "./db/client";
import { createApp } from "./app";
import { firebaseVerifier } from "./auth/verify";
import { cloudinaryStorage } from "./storage/storage";

const REQUIRED: (keyof Config)[] = [
  "DATABASE_URL",
  "FIREBASE_PROJECT_ID",
  "FIREBASE_CLIENT_EMAIL",
  "FIREBASE_PRIVATE_KEY",
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
];

// Fail fast, naming only the keys (never their values).
const missing = REQUIRED.filter((k) => config[k] === undefined);
if (missing.length > 0) {
  console.error(`Missing required environment variable(s): ${missing.join(", ")}. See .env.example.`);
  process.exit(1);
}

const { db, pool } = createDb(config.DATABASE_URL!);
const app = createApp({
  db,
  verifyToken: firebaseVerifier(config),
  storage: cloudinaryStorage(),
  now: () => new Date(),
});

const server = app.listen(config.PORT, () => {
  console.log(`hospital-server listening on port ${config.PORT}`);
});

let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down`);
  const forceTimer = setTimeout(() => {
    console.error("shutdown timed out after 10s, forcing exit");
    process.exit(1);
  }, 10_000);
  forceTimer.unref();
  server.close(() => {
    pool.end().then(
      () => process.exit(0),
      (err) => {
        console.error("error closing pool", err);
        process.exit(1);
      },
    );
  });
  server.closeIdleConnections();
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
