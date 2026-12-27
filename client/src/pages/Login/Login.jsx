import { useContext, useState } from "react";
import { REQUIRE_EMAIL_VERIFICATION } from "../../utils/authFlags";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router";
import { AuthContext } from "../../Context/AuthContext";
import { HiOutlineEye, HiEyeSlash } from "react-icons/hi2";
import Logo from "../../component/Brand/Logo";
import useT from "../../i18n/useT";

const loginErrorMessage = (error) => {
  switch (error?.code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Invalid email or password.";
    case "auth/too-many-requests":
      return "Too many failed sign-in attempts. Please wait a moment and try again.";
    case "auth/network-request-failed":
      return "Network error. Check your connection and try again.";
    default:
      return "Could not sign in. Please try again.";
  }
};

const resetErrorMessage = (error) => {
  switch (error?.code) {
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/too-many-requests":
      return "Too many requests. Please wait a moment and try again.";
    case "auth/network-request-failed":
      return "Network error. Check your connection and try again.";
    default:
      return "Could not send password reset email. Please try again.";
  }
};

const Login = () => {
  const { t } = useT();
  const location = useLocation();
  const justRegistered = Boolean(location.state?.registered);
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
    clearErrors,
  } = useForm({ defaultValues: { email: location.state?.email || "" } });
  const { signIn, resetPassword } = useContext(AuthContext);
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState("");
  const [resetNotice, setResetNotice] = useState(null);

  const passwordField = register("password", { required: "Password is required" });

  const onSubmit = async (data) => {
    const { email, password } = data;
    setLoading(true);
    setAuthError("");
    setResetNotice(null);
    clearErrors("password");

    try {
      const result = await signIn(email, password);
      const safeRedirect =
        typeof location.state === "string" &&
        location.state.startsWith("/") &&
        !location.state.startsWith("//")
          ? location.state
          : "/";
      const destination = REQUIRE_EMAIL_VERIFICATION && !result?.user?.emailVerified
        ? "/auth/verify-email"
        : safeRedirect;

      navigate(destination);
    } catch (error) {
      setLoading(false);
      setAuthError(loginErrorMessage(error));
    }
  };

  const handleForgotPassword = async () => {
    if (loading || resetting) return;
    setAuthError("");
    setResetNotice(null);

    const email = (getValues("email") || "").trim();
    if (!email) {
      setResetNotice({
        tone: "danger",
        text: "Please enter your email address first.",
      });
      return;
    }

    setResetting(true);
    try {
      await resetPassword(email);
      setResetNotice({
        tone: "success",
        text: "Password reset email sent. Check your inbox.",
      });
    } catch (error) {
      setResetNotice({
        tone: "danger",
        text: resetErrorMessage(error),
      });
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-[460px] app-surface p-6 sm:p-8">
        <div className="mb-7">
          <Link to="/" className="inline-flex items-center rounded-[10px]">
            <Logo size={32} />
          </Link>
        </div>

        <div className="mb-6">
          <h1 className="app-heading">{t("Sign in")}</h1>
          <p className="text-[15px] text-muted mt-1.5">
            {t("Enter your email and password to access your account.")}
          </p>
        </div>

        {justRegistered && (
          <div role="status" className="app-notice app-notice-success mb-5">
            {t("Account created. Sign in with your new email and password.")}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          {/* Email Field */}
          <div className="app-field">
            <label htmlFor="login-email" className="app-label">
              {t("Email address")}
            </label>
            <input
              id="login-email"
              type="email"
              aria-invalid={Boolean(errors.email)}
              className="app-input"
              placeholder="name@example.com"
              {...register("email", { required: "Email is required" })}
            />
            {errors.email && (
              <p className="app-error-text">{t(errors.email.message)}</p>
            )}
          </div>

          {/* Password Field */}
          <div className="app-field">
            <label htmlFor="login-password" className="app-label">
              {t("Password")}
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                aria-invalid={Boolean(errors.password || authError)}
                className="app-input pr-12"
                placeholder="••••••••"
                {...passwordField}
                onChange={(e) => {
                  passwordField.onChange(e);
                  if (errors.password) clearErrors("password");
                  if (authError) setAuthError("");
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? t("Hide password") : t("Show password")}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 inline-flex items-center justify-center rounded-[8px] text-muted hover:text-ink hover:bg-canvas transition-colors cursor-pointer"
              >
                {showPassword ? <HiEyeSlash size={18} /> : <HiOutlineEye size={18} />}
              </button>
            </div>

            {errors.password && (
              <p className="app-error-text" role="alert">
                {t(errors.password.message)}
              </p>
            )}
          </div>

          {/* Forgot Password */}
          <div className="flex justify-end text-sm pt-0.5">
            <button
              type="button"
              onClick={handleForgotPassword}
              disabled={loading || resetting}
              className="app-link inline-flex items-center min-h-[44px] text-sm cursor-pointer bg-transparent border-0 px-1"
            >
              {resetting ? t("Sending reset email…") : t("Forgot password?")}
            </button>
          </div>

          {authError && (
            <div className="app-notice app-notice-danger" role="alert">
              {t(authError)}
            </div>
          )}

          {resetNotice && (
            <div
              className={`app-notice ${
                resetNotice.tone === "success"
                  ? "app-notice-success"
                  : "app-notice-danger"
              }`}
              role={resetNotice.tone === "success" ? "status" : "alert"}
            >
              {t(resetNotice.text)}
            </div>
          )}

          {/* Login Button */}
          <button
            type="submit"
            disabled={loading || resetting}
            className="app-action w-full"
          >
            {loading ? (
              <>
                <span className="loading loading-spinner loading-sm" aria-hidden="true"></span>
                <span>{t("Signing in…")}</span>
              </>
            ) : (
              t("Sign in")
            )}
          </button>
        </form>

        {/* Sign Up Link */}
        <p className="text-center mt-6 text-sm text-muted">
          {t("Don't have an account?")}{" "}
          <Link to="/auth/register" className="app-link">
            {t("Create free account")}
          </Link>
        </p>
      </div>
    </div>
  );
};

export default Login;