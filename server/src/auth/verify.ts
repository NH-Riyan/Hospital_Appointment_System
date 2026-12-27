import type { Config } from "../config";

/** authTime: when the person last entered their password or otherwise signed in, in seconds since the epoch. */
export type TokenVerifier = (
  token: string,
) => Promise<{ uid: string; email: string; emailVerified: boolean; authTime?: number }>;

type FirebaseConfig = Pick<Config, "FIREBASE_PROJECT_ID" | "FIREBASE_CLIENT_EMAIL" | "FIREBASE_PRIVATE_KEY">;

/**
 * Verifies Firebase ID tokens. firebase-admin is initialised lazily on the first
 * verification so tests (which inject a fake verifier) never touch it.
 */
function lazyFirebaseAuth(cfg: FirebaseConfig) {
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
  return getAuthLazy;
}

export function firebaseVerifier(cfg: FirebaseConfig): TokenVerifier {
  const getAuthLazy = lazyFirebaseAuth(cfg);
  return async (token) => {
    const decoded = await (await getAuthLazy()).verifyIdToken(token);
    if (!decoded.email) throw new Error("Token has no email");
    return {
      uid: decoded.uid,
      email: decoded.email.trim().toLowerCase(),
      emailVerified: decoded.email_verified === true,
      authTime: typeof decoded.auth_time === "number" ? decoded.auth_time : undefined,
    };
  };
}

/** Creates and disables sign-in accounts for people the admin adds (hospital staff). */
export type AccountAdmin = {
  /** Creates a passwordless, email-verified account. Throws AccountExistsError when the email is taken. */
  createUser(input: { email: string; name: string }): Promise<{ uid: string }>;
  setDisabled(uid: string, disabled: boolean): Promise<void>;
};

export class AccountExistsError extends Error {}

export function firebaseAccountAdmin(cfg: FirebaseConfig): AccountAdmin {
  const getAuthLazy = lazyFirebaseAuth(cfg);
  return {
    async createUser({ email, name }) {
      try {
        // No password: the person sets one through the "set your password" email.
        const user = await (await getAuthLazy()).createUser({ email, displayName: name, emailVerified: true });
        return { uid: user.uid };
      } catch (err) {
        if ((err as { code?: string })?.code === "auth/email-already-exists") throw new AccountExistsError("email exists");
        throw err;
      }
    },
    async setDisabled(uid, disabled) {
      const auth = await getAuthLazy();
      await auth.updateUser(uid, { disabled });
      // Signs the person out of open sessions too.
      if (disabled) await auth.revokeRefreshTokens(uid);
    },
  };
}

/** Looks up whether a sign-in account's email is verified, straight from Firebase. */
export function firebaseEmailVerified(cfg: FirebaseConfig): (uid: string) => Promise<boolean> {
  const getAuthLazy = lazyFirebaseAuth(cfg);
  return async (uid) => (await (await getAuthLazy()).getUser(uid)).emailVerified === true;
}
