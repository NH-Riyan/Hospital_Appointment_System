import { useContext, useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { AuthContext } from "../../Context/AuthContext";
import useMe from "../../component/Hooks/useMe";
import { Spinner } from "../../component/PrivateRoutes/AccountGuard";
import Logo from "../../component/Brand/Logo";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useT from "../../i18n/useT";

const readPendingRegistration = () => {
  try {
    const raw = sessionStorage.getItem("pendingRegistration");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const VerifyEmail = () => {
  const { t } = useT();
  const { user, loading, sendVerificationEmail, reloadUser, logOut } =
    useContext(AuthContext);
  const { refetch } = useMe();
  const axiosSecure = useAxiosSecure();
  const navigate = useNavigate();

  const [checking, setChecking] = useState(false);
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [warning, setWarning] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/auth/login" replace />;

  const handleContinue = async () => {
    setChecking(true);
    setWarning("");
    setError("");
    try {
      const verified = await reloadUser();
      if (!verified) {
        setWarning("Your email is not verified yet.");
        return;
      }
      const result = await refetch();
      if (result.isError) {
        setError("Could not check your account status. Please try again.");
        return;
      }
      if (result.data?.notRegistered) {
        // Create the server account from the details saved at sign-up, so the
        // user never sees the Finish registration form after verifying.
        const pending = readPendingRegistration();
        if (pending) {
          try {
            const role =
              pending.role === "doctor" ? "doctor" : "patient";
            await axiosSecure.post("/auth/register", {
              role,
              name: pending.name || user.displayName || undefined,
              phone: pending.phone || undefined,
              photoUrl: pending.photoUrl || user.photoURL || undefined,
            });
          } catch (err) {
            const code = err?.response?.data?.error?.code;
            if (code !== "already_registered") {
              if (err?.response?.status === 403 && code === "not_invited") {
                setError(
                  "আপনার ইমেইলটি এখনো কোনো ডাক্তার অ্যাসিস্ট্যান্ট হিসেবে যোগ করেননি। ডাক্তারকে আপনার ইমেইল যোগ করতে বলুন, তারপর আবার চেষ্টা করুন।"
                );
              } else {
                setError(
                  err?.response?.data?.error?.message ||
                    "Could not create your account. Please try again."
                );
              }
              return;
            }
          }
          sessionStorage.removeItem("pendingRegistration");
          await refetch();
        }
        // Without saved details the account guard shows Finish registration as a fallback.
      }
      navigate("/", { replace: true });
    } catch (err) {
      console.error("Verification check error:", err);
      setError("Could not check your verification status. Please try again.");
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    setSending(true);
    setWarning("");
    setError("");
    setSent(false);
    try {
      await sendVerificationEmail();
      setSent(true);
      setCooldown(60);
    } catch (err) {
      if (err?.code === "auth/too-many-requests") {
        setError(
          "Too many verification emails requested. Please wait a minute before trying again."
        );
        setCooldown((prev) => (prev > 0 ? prev : 60));
      } else {
        setError("Could not send verification email. Please try again.");
      }
    } finally {
      setSending(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await logOut();
    } catch (err) {
      console.error("Sign out error:", err);
    }
  };

  const [beforeEmail, afterEmail] = t(
    "Check your email. We sent a verification link to {email}. Open it, then come back and press Continue."
  ).split("{email}");

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-4 py-10">
      <div className="w-full max-w-[460px] app-surface p-6 sm:p-8">
        <div className="mb-7">
          <Link to="/" className="inline-flex items-center rounded-[10px]">
            <Logo size={32} />
          </Link>
        </div>

        <div className="mb-6">
          <h1 className="app-heading">{t("Verify your email")}</h1>
          <p className="text-[15px] text-muted mt-1.5">
            {beforeEmail}
            <span className="font-semibold text-ink">{user.email}</span>
            {afterEmail}
          </p>
        </div>

        <div className="space-y-3">
          {warning && (
            <div className="app-notice app-notice-warning" role="status">
              {t(warning)}
            </div>
          )}

          {sent && (
            <div className="app-notice app-notice-success" role="status">
              {t("Sent.")}
            </div>
          )}

          {error && (
            <div className="app-notice app-notice-danger" role="alert">
              {t(error)}
            </div>
          )}

          <button
            type="button"
            onClick={handleContinue}
            disabled={checking || sending}
            className="app-action w-full"
          >
            {checking ? (
              <>
                <span
                  className="loading loading-spinner loading-sm"
                  aria-hidden="true"
                ></span>
                <span>{t("Checking…")}</span>
              </>
            ) : (
              t("Continue")
            )}
          </button>

          <button
            type="button"
            onClick={handleResend}
            disabled={sending || cooldown > 0}
            className="app-action app-action-secondary w-full"
          >
            {sending
              ? t("Sending…")
              : cooldown > 0
                ? t("Resend email ({n}s)", { n: cooldown })
                : t("Resend email")}
          </button>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={checking || sending}
            className="app-action app-action-secondary w-full"
          >
            {t("Sign out")}
          </button>
        </div>
      </div>
    </div>
  );
};

export default VerifyEmail;
