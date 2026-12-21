import type { Config } from "../config";

export type TokenVerifier = (token: string) => Promise<{ uid: string; email: string; emailVerified: boolean }>;

type FirebaseConfig = Pick<Config, "FIREBASE_PROJECT_ID" | "FIREBASE_CLIENT_EMAIL" | "FIREBASE_PRIVATE_KEY">;

/**
 * Verifies Firebase ID tokens. firebase-admin is initialised lazily on the first
 * verification so tests (which inject a fake verifier) never touch it.
 */
export function firebaseVerifier(cfg: FirebaseConfig): TokenVerifier {
  let authPromise: Promise<import("firebase-admin/auth").Auth> | undefined;

  const getAuthLazy = () => {
    authPromise ??= (async () => {
      const { cert, getApps, initializeApp } = await import("firebase-admin/app");
      const { getAuth } = await import("firebase-admin/auth");
      const { FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY } = cfg;
      if (!FIREBASE_PROJECT_ID || !FIREBASE_CLIENT_EMAIL || !FIREBASE_PRIVATE_KEY) {
        throw new Error("Missing Firebase credentials");
      }
      const app =
        getApps()[0] ??
        initializeApp({
          credential: cert({
            projectId: FIREBASE_PROJECT_ID,
            clientEmail: FIREBASE_CLIENT_EMAIL,
            privateKey: FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
          }),
        });
      return getAuth(app);
    })();
    // do not cache a failed initialisation
    authPromise.catch(() => {
      authPromise = undefined;
    });
    return authPromise;
  };

  return async (token) => {
    const decoded = await (await getAuthLazy()).verifyIdToken(token);
    if (!decoded.email) throw new Error("Token has no email");
    return { uid: decoded.uid, email: decoded.email.trim().toLowerCase(), emailVerified: decoded.email_verified === true };
  };
}
