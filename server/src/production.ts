import { config, type Config } from "./config";
import { createDb } from "./db/client";
import { createApp } from "./app";
import { firebaseAccountAdmin, firebaseVerifier } from "./auth/verify";
import { cloudinaryStorage } from "./storage/storage";
import { openAiCompatibleChat } from "./lib/ai";

const REQUIRED: (keyof Config)[] = [
  "DATABASE_URL",
  "FIREBASE_PROJECT_ID",
  "FIREBASE_CLIENT_EMAIL",
  "FIREBASE_PRIVATE_KEY",
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
];

/** Names of required env vars that are unset (never their values). */
export function missingEnv(): (keyof Config)[] {
  return REQUIRED.filter((k) => config[k] === undefined);
}

/** Builds the real app (Neon, Firebase, Cloudinary). Used by the local server and the Vercel function. */
export function buildProductionApp() {
  const missing = missingEnv();
  if (missing.length > 0) {
    throw new Error(`Missing required environment variable(s): ${missing.join(", ")}. See .env.example.`);
  }
  // Serverless instances each hold their own pool: keep it small and let idle clients go.
  const onVercel = Boolean(process.env.VERCEL);
  const { db, pool } = createDb(config.DATABASE_URL!, onVercel ? { max: 3, idleTimeoutMillis: 10_000 } : {});
  const aiKey = config.AI_API_KEY ?? config.GROQ_API_KEY;
  const app = createApp({
    db,
    verifyToken: firebaseVerifier(config),
    accounts: firebaseAccountAdmin(config),
    storage: cloudinaryStorage(),
    now: () => new Date(),
    aiChat: aiKey ? openAiCompatibleChat({ baseUrl: config.AI_BASE_URL, apiKey: aiKey, model: config.AI_MODEL }) : null,
  });
  return { app, pool };
}
