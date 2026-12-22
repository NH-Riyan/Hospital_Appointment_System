import { useContext, useState } from "react";
import { REQUIRE_EMAIL_VERIFICATION } from "../../utils/authFlags";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router";
import { AuthContext } from "../../Context/AuthContext";
import { auth } from "../../Firebase/firebase.init";
import axios from "axios";
import { FaUser, FaUserMd, FaUserNurse, FaCheckCircle } from "react-icons/fa";
import { HiOutlineEye, HiEyeSlash } from "react-icons/hi2";
import Logo from "../../component/Brand/Logo";

const API_BASE = `${import.meta.env.VITE_API_URL || "http://localhost:3000"}/api`;

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_BYTES = 2 * 1024 * 1024;

const registerErrorMessage = (error) => {
  switch (error?.code) {
    case "auth/email-already-in-use":
      return "An account with this email already exists. Try signing in instead.";
    case "auth/weak-password":
      return "Password is too weak. Use at least 6 characters with uppercase, lowercase, and a number.";
    case "auth/network-request-failed":
      return "Network error. Check your connection and try again.";
    default:
      return "Could not create your account. Please try again.";
  }
};

const Register = () => {
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm();

  const passwordValue = watch("password");
  const role = watch("role");
  const { createUser, updateUserProfile, sendVerificationEmail, logOut } = useContext(AuthContext);
  const [dp, setDP] = useState("");
  const [uploading, setUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const navigate = useNavigate();

  const onSubmit = async (data) => {
    setIsSubmitting(true);
    setSubmitError("");
    const { name, phone, email, password, role } = data;
    let createdUid = null;

    try {
      const result = await createUser(email, password);
      createdUid = result.user.uid;
      if (updateUserProfile && name) {
        await updateUserProfile({ displayName: name, photoURL: dp });
      }

      sessionStorage.setItem(
        "pendingRegistration",
        JSON.stringify({
          role,
          name,
          phone: phone || "",
          photoUrl: dp || "",
        })
      );

      if (REQUIRE_EMAIL_VERIFICATION) {
        await sendVerificationEmail();
        navigate("/auth/verify-email");
      } else {
        // Verification is off: create the server account now, then send the
        // user to sign in. FinishRegistration stays only as a fallback.
        let serverReady = false;
        let notInvited = false;
        try {
          const token = await result.user.getIdToken();
          await axios.post(
            `${API_BASE}/auth/register`,
            { role, name, phone: phone || undefined, photoUrl: dp || undefined },
            { headers: { Authorization: `Bearer ${token}` } }
          );
          serverReady = true;
        } catch (err) {
          const code = err?.response?.data?.error?.code;
          serverReady = code === "already_registered";
          notInvited = err?.response?.status === 403 && code === "not_invited";
        }

        if (serverReady) {
          sessionStorage.removeItem("pendingRegistration");
          await logOut();
          navigate("/auth/login", { replace: true, state: { registered: true, email } });
        } else {
          if (notInvited) {
            sessionStorage.setItem(
              "pendingRegistration",
              JSON.stringify({
                role,
                name,
                phone: phone || "",
                photoUrl: dp || "",
                notInvited: true,
              })
            );
          }
          // Server unreachable or email not invited yet: the account guard shows FinishRegistration to retry.
          navigate("/");
        }
      }
    } catch (error) {
      // If Firebase sign-up succeeded before sending failed, let the user resend from /auth/verify-email.
      if (createdUid && auth.currentUser?.uid === createdUid) {
        navigate(REQUIRE_EMAIL_VERIFICATION ? "/auth/verify-email" : "/");
        return;
      }
      setSubmitError(registerErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setPhotoError("");
    if (!ALLOWED_TYPES.has(file.type)) {
      e.target.value = "";
      setDP("");
      setPhotoError("Please choose a JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      e.target.value = "";
      setDP("");
      setPhotoError("Photo must be 2 MB or smaller.");
      return;
    }

    const formData = new FormData();
    formData.append("image", file);
    setUploading(true);

    try {
      const imgURL = `https://api.imgbb.com/1/upload?key=${import.meta.env.VITE_imgbb_key}`;
      const res = await axios.post(imgURL, formData);
      const photoUrl = res?.data?.data?.display_url;

      if (typeof photoUrl !== "string" || !photoUrl.startsWith("https://")) {
        throw new Error("Image host did not return a valid HTTPS URL.");
      }

      setDP(photoUrl);
    } catch (err) {
      e.target.value = "";
      setDP("");
      setPhotoError(
        err?.message === "Image host did not return a valid HTTPS URL."
          ? err.message
          : "Could not upload photo. Please try again."
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center px-4 py-6">
      <div className="w-full max-w-[760px] app-surface p-6 sm:p-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <h1 className="app-heading">Create account</h1>
            <p className="text-[15px] text-muted mt-1">
              Fill in your details to get started.
            </p>
          </div>
          <Link to="/" className="inline-flex items-center rounded-[10px]" aria-label="MediCare home">
            <Logo size={28} />
          </Link>
        </div>

        {/* Two columns on wider screens so the whole form fits without scrolling. */}
        <form
          onSubmit={handleSubmit(onSubmit)}
          className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4"
        >
          {/* Role Selection */}
          <div className="app-field sm:col-span-2">
            <span className="app-label">Account type</span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label
                className={`relative min-h-[56px] flex items-center gap-3 py-2.5 px-3.5 border rounded-[12px] cursor-pointer transition-colors focus-within:outline-2 focus-within:outline-brand focus-within:outline-offset-2 ${
                  role === "doctor"
                    ? "border-brand bg-[rgb(20_125_120/0.08)] ring-1 ring-brand text-ink"
                    : "border-line bg-white text-muted hover:bg-canvas"
                }`}
              >
                <input
                  type="radio"
                  value="doctor"
                  className="sr-only"
                  {...register("role", { required: "Select type" })}
                />
                <FaUserMd
                  className={`text-lg shrink-0 ${
                    role === "doctor" ? "text-brand" : "text-muted"
                  }`}
                  aria-hidden="true"
                />
                <span className="flex flex-col leading-tight min-w-0"><span className="font-semibold text-sm text-ink">Doctor</span><span className="text-xs text-muted mt-0.5">Offer consultations</span></span>
                {role === "doctor" && (
                  <FaCheckCircle className="ml-auto text-brand text-sm shrink-0" aria-hidden="true" />
                )}
              </label>

              <label
                className={`relative min-h-[56px] flex items-center gap-3 py-2.5 px-3.5 border rounded-[12px] cursor-pointer transition-colors focus-within:outline-2 focus-within:outline-brand focus-within:outline-offset-2 ${
                  role === "patient"
                    ? "border-brand bg-[rgb(20_125_120/0.08)] ring-1 ring-brand text-ink"
                    : "border-line bg-white text-muted hover:bg-canvas"
                }`}
              >
                <input
                  type="radio"
                  value="patient"
                  className="sr-only"
                  {...register("role", { required: "Select type" })}
                />
                <FaUser
                  className={`text-lg shrink-0 ${
                    role === "patient" ? "text-brand" : "text-muted"
                  }`}
                  aria-hidden="true"
                />
                <span className="flex flex-col leading-tight min-w-0"><span className="font-semibold text-sm text-ink">Patient</span><span className="text-xs text-muted mt-0.5">Book and track visits</span></span>
                {role === "patient" && (
                  <FaCheckCircle className="ml-auto text-brand text-sm shrink-0" aria-hidden="true" />
                )}
              </label>

              <label
                className={`relative min-h-[56px] flex items-center gap-3 py-2.5 px-3.5 border rounded-[12px] cursor-pointer transition-colors focus-within:outline-2 focus-within:outline-brand focus-within:outline-offset-2 ${
                  role === "assistant"
                    ? "border-brand bg-[rgb(20_125_120/0.08)] ring-1 ring-brand text-ink"
                    : "border-line bg-white text-muted hover:bg-canvas"
                }`}
              >
                <input
                  type="radio"
                  value="assistant"
                  className="sr-only"
                  {...register("role", { required: "Select type" })}
                />
                <FaUserNurse
                  className={`text-lg shrink-0 ${
                    role === "assistant" ? "text-brand" : "text-muted"
                  }`}
                  aria-hidden="true"
                />
                <span className="flex flex-col leading-tight min-w-0"><span className="font-semibold text-sm text-ink">Assistant</span><span className="text-xs text-muted mt-0.5">Work for a doctor</span></span>
                {role === "assistant" && (
                  <FaCheckCircle className="ml-auto text-brand text-sm shrink-0" aria-hidden="true" />
                )}
              </label>
            </div>
            {role === "assistant" && (
              <p className="app-help">
                Use the email your doctor added. You can only sign up after they add you.
              </p>
            )}
            {errors.role && (
              <p className="app-error-text">{errors.role.message}</p>
            )}
          </div>

          {/* Name & Phone */}
          <div className="app-field">
            <label htmlFor="reg-name" className="app-label">
              Full name
            </label>
            <input
              id="reg-name"
              type="text"
              aria-invalid={Boolean(errors.name)}
              className="app-input"
              placeholder="John Doe"
              {...register("name", { required: "Name is required" })}
            />
            {errors.name && (
              <p className="app-error-text">{errors.name.message}</p>
            )}
          </div>

          <div className="app-field">
            <label htmlFor="reg-phone" className="app-label">
              Phone
            </label>
            <input
              id="reg-phone"
              type="tel"
              aria-invalid={Boolean(errors.phone)}
              className="app-input"
              placeholder="01XXXXXXXXX"
              {...register("phone", {
                required: "Phone is required",
                pattern: {
                  value: /^01\d{9}$/,
                  message: "Invalid format (01...)",
                },
              })}
            />
            {errors.phone && (
              <p className="app-error-text">{errors.phone.message}</p>
            )}
          </div>

          {/* Email & Photo */}
          <div className="app-field">
            <label htmlFor="reg-email" className="app-label">
              Email
            </label>
            <input
              id="reg-email"
              type="email"
              aria-invalid={Boolean(errors.email)}
              className="app-input"
              placeholder="name@example.com"
              {...register("email", {
                required: "Email is required",
                pattern: {
                  value: /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i,
                  message:
                    "Use a valid email address (e.g. name@example.com)",
                },
              })}
            />
            {errors.email && (
              <p className="app-error-text">{errors.email.message}</p>
            )}
          </div>

          <div className="app-field">
            <label htmlFor="reg-photo" className="app-label">
              Profile photo
            </label>
            <div className="relative min-h-[44px]">
              <input
                id="reg-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-invalid={Boolean(photoError)}
                onChange={handleImageUpload}
                disabled={uploading}
                className="app-input"
              />

              {uploading && (
                <div className="absolute inset-0 bg-white/90 flex items-center justify-center rounded-[10px] z-10 border border-line">
                  <span className="text-xs text-brand font-semibold flex items-center gap-1.5">
                    <span className="loading loading-spinner loading-xs" aria-hidden="true"></span>
                    Uploading…
                  </span>
                </div>
              )}

              {!uploading && dp && (
                <div className="mt-1.5 inline-flex items-center gap-1 text-xs text-brand font-semibold">
                  <FaCheckCircle aria-hidden="true" /> Ready
                </div>
              )}
            </div>
            {photoError ? (
              <p role="alert" className="app-error-text">
                {photoError}
              </p>
            ) : (
              <p className="app-help">JPG, PNG, or WebP, up to 2 MB.</p>
            )}
          </div>

          {/* Passwords - INDEPENDENT VISIBILITY */}
          <div className="app-field">
            <label htmlFor="reg-password" className="app-label">
              Password
            </label>
            <div className="relative">
              <input
                id="reg-password"
                type={showPassword ? "text" : "password"}
                aria-invalid={Boolean(errors.password)}
                className="app-input pr-12"
                placeholder="••••••••"
                {...register("password", {
                  required: "Password is required",
                  minLength: { value: 6, message: "Min 6 characters" },
                  validate: {
                    hasUpper: (val) =>
                      /[A-Z]/.test(val) ||
                      "Must include an uppercase letter",
                    hasLower: (val) =>
                      /[a-z]/.test(val) ||
                      "Must include a lowercase letter",
                    hasNumber: (val) =>
                      /[0-9]/.test(val) || "Must include a number",
                  },
                })}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 inline-flex items-center justify-center rounded-[8px] text-muted hover:text-ink hover:bg-canvas transition-colors cursor-pointer"
              >
                {showPassword ? (
                  <HiEyeSlash size={18} />
                ) : (
                  <HiOutlineEye size={18} />
                )}
              </button>
            </div>
            {errors.password ? (
              <p className="app-error-text">{errors.password.message}</p>
            ) : (
              <p className="app-help">
                At least 6 characters, with uppercase, lowercase, and a number.
              </p>
            )}
          </div>

          <div className="app-field">
            <label htmlFor="reg-confirm-password" className="app-label">
              Confirm password
            </label>
            <div className="relative">
              <input
                id="reg-confirm-password"
                type={showConfirmPassword ? "text" : "password"}
                aria-invalid={Boolean(errors.confirmPassword)}
                className="app-input pr-12"
                placeholder="••••••••"
                {...register("confirmPassword", {
                  required: "Required",
                  validate: (val) => {
                    if (passwordValue != val)
                      return "Passwords do not match";
                  },
                })}
              />
              <button
                type="button"
                onClick={() =>
                  setShowConfirmPassword(!showConfirmPassword)
                }
                aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 inline-flex items-center justify-center rounded-[8px] text-muted hover:text-ink hover:bg-canvas transition-colors cursor-pointer"
              >
                {showConfirmPassword ? (
                  <HiEyeSlash size={18} />
                ) : (
                  <HiOutlineEye size={18} />
                )}
              </button>
            </div>
            {errors.confirmPassword && (
              <p className="app-error-text">
                {errors.confirmPassword.message}
              </p>
            )}
          </div>

          {submitError && (
            <div className="app-notice app-notice-danger sm:col-span-2" role="alert">
              {submitError}
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isSubmitting || uploading}
            className="app-action w-full mt-1 sm:col-span-2"
          >
            {isSubmitting ? (
              <>
                <span className="loading loading-spinner loading-sm" aria-hidden="true"></span>
                <span>Creating account…</span>
              </>
            ) : (
              "Create account"
            )}
          </button>
        </form>

        <p className="text-center mt-5 text-sm text-muted">
          Already have an account?{" "}
          <Link to="/auth/login" className="app-link">
            Sign in here
          </Link>
        </p>
      </div>
    </div>
  );
};

export default Register;
