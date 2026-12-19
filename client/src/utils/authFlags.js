// Email verification is off by default so demo emails work during testing.
// Set VITE_REQUIRE_EMAIL_VERIFICATION=true (and REQUIRE_EMAIL_VERIFICATION=true on the server) to enforce it.
export const REQUIRE_EMAIL_VERIFICATION = import.meta.env.VITE_REQUIRE_EMAIL_VERIFICATION === "true";
