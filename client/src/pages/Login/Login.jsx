import React, { useContext, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router";
import { AuthContext } from "../../Context/AuthContext";
import { FaHospital } from "react-icons/fa";
import { HiOutlineEye, HiEyeSlash } from "react-icons/hi2";

const Login = () => {
  const {
    register,
    handleSubmit,
    formState: { errors },
    setError, // ✅ Added setError to manually trigger validation errors
    clearErrors, // ✅ Added to clear errors when user starts typing again
  } = useForm();
  const { signIn } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState(""); // ✅ State for general auth errors

  const onSubmit = async (data) => {
    const { email, password } = data;
    setLoading(true);
    setAuthError(""); // Clear previous errors
    clearErrors("password"); // Clear field-specific errors

    try {
      await signIn(email, password);
      
      // Small delay for UX smoothness
      setTimeout(() => {
        navigate(location.state ? location.state : "/");
      }, 1000);
    } catch (error) {
      console.error("Login error:", error.message);
      setLoading(false);
      
      // ✅ Set specific error for password field if it's a credential issue
      if (error.code === 'auth/wrong-password' || error.code === 'auth/user-not-found') {
        setError("password", {
          type: "manual",
          message: "Invalid email or password."
        });
      } else {
        setAuthError(error.message);
      }
    }
  };

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-4 py-8">
      <div className="w-full max-w-md app-surface p-6 sm:p-8">
        <div className="flex items-center gap-2.5 text-navy font-bold text-lg mb-6">
          <span className="w-9 h-9 rounded-md bg-navy text-white grid place-items-center shrink-0">
            <FaHospital aria-hidden="true" />
          </span>
          <span>MediCare</span>
        </div>

        <div className="mb-6">
          <h1 className="app-heading">Sign In</h1>
          <p className="text-sm text-muted mt-1">
            Please enter your details to access your account.
          </p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {/* Email Field */}
          <div className="app-field">
            <label htmlFor="login-email" className="app-label">
              Email Address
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
              <p className="app-error-text">{errors.email.message}</p>
            )}
          </div>

          {/* Password Field */}
          <div className="app-field">
            <label htmlFor="login-password" className="app-label">
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                aria-invalid={Boolean(errors.password || authError)}
                className="app-input pr-10"
                placeholder="••••••••"
                {...register("password", { required: "Password is required" })}
                onChange={(e) => {
                  if (errors.password) clearErrors("password");
                  if (authError) setAuthError("");
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink transition-colors cursor-pointer"
              >
                {showPassword ? <HiEyeSlash size={18} /> : <HiOutlineEye size={18} />}
              </button>
            </div>

            {(errors.password || authError) && (
              <p className="app-error-text" role="alert">
                Please check your credentials and try again.
              </p>
            )}
          </div>

          {/* Remember & Forgot */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm pt-1">
            <label className="flex items-center gap-2 cursor-pointer text-ink">
              <input
                type="checkbox"
                className="w-4 h-4 rounded border-line accent-brand"
              />
              <span>Remember me</span>
            </label>
            <a href="#" className="app-link text-sm">
              Forgot password?
            </a>
          </div>

          {/* Login Button */}
          <button
            type="submit"
            disabled={loading}
            className="app-action w-full mt-2"
          >
            {loading ? (
              <>
                <span className="loading loading-spinner loading-sm" aria-hidden="true"></span>
                <span>Signing in…</span>
              </>
            ) : (
              "Sign In to Account"
            )}
          </button>
        </form>

        {/* Sign Up Link */}
        <p className="text-center mt-6 text-sm text-muted">
          Don&apos;t have an account?{" "}
          <Link to="/auth/register" className="app-link">
            Create free account
          </Link>
        </p>
      </div>
    </div>
  );
};

export default Login;