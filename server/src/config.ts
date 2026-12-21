import "dotenv/config";
import { z } from "zod";

// Everything is optional at parse time so tests and tooling run with no env.
// Consumers that need a value (db client, firebase, cloudinary) must assert it.
const schema = z.object({
  DATABASE_URL: z.string().optional(),
  TEST_DATABASE_URL: z.string().optional(),
  CLIENT_ORIGIN: z.string().default("http://localhost:5173"),
  FIREBASE_PROJECT_ID: z.string().optional(),
  FIREBASE_CLIENT_EMAIL: z.string().optional(),
  FIREBASE_PRIVATE_KEY: z.string().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  PORT: z.coerce.number().int().positive().default(3000),
  // Number of reverse proxies in front of the server (1 behind one proxy) so req.ip reflects the client IP.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  // Off by default so demo emails work while testing; set to "true" to enforce inbox verification.
  REQUIRE_EMAIL_VERIFICATION: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  // On by default; set to "false" to disable API rate limiting.
  RATE_LIMIT: z.enum(["true", "false"]).default("true").transform((v) => v === "true"),
  // Optional AI provider (any OpenAI-compatible API) for the prescription allergy check.
  AI_BASE_URL: z.string().default("https://api.groq.com/openai/v1"),
  AI_API_KEY: z.string().optional(),
  // Accepted as the AI key when AI_API_KEY is unset.
  GROQ_API_KEY: z.string().optional(),
  AI_MODEL: z.string().default("openai/gpt-oss-120b"),
});

export type Config = z.infer<typeof schema>;

// Treat empty strings (e.g. `KEY=` in .env) as unset.
const raw = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ""));

export const config: Config = schema.parse(raw);

export function requireConfig<K extends keyof Config>(key: K): NonNullable<Config[K]> {
  const v = config[key];
  if (v === undefined || v === null) throw new Error(`Missing required env var ${String(key)}`);
  return v as NonNullable<Config[K]>;
}
