import React, { useContext, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router";
import { AuthContext } from "../../Context/AuthContext";
import { auth } from "../../Firebase/firebase.init";
import axios from "axios";
import { useQueryClient } from "@tanstack/react-query";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { FaHospital, FaUser, FaUserMd, FaCheckCircle } from "react-icons/fa";
import { HiOutlineEye, HiEyeSlash } from "react-icons/hi2";

const Register = () => {
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm();

  const passwordValue = watch("password");
  const role = watch("role");
  const { createUser, updateUserProfile } = useContext(AuthContext);
  const [dp, setDP] = useState("");
  const [uploading, setUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const navigate = useNavigate();
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();

  const onSubmit = async (data) => {
    setIsSubmitting(true);
    const { name, phone, email, password, role } = data;
    let registered = false;
    let createdUid = null;

    try {
      const result = await createUser(email, password);
      createdUid = result.user.uid;
      if (updateUserProfile && name) {
        await updateUserProfile({ displayName: name, photoURL: dp });
      }

      const res = await axiosSecure.post("/auth/register", {
        role,
        name,
        phone: phone || undefined,
        photoUrl: dp || undefined,
      });
      registered = true;
      queryClient.setQueryData(["me", result.user.uid], {
        me: res.data,
        notRegistered: false,
        disabled: false,
      });

      navigate(role === "doctor" ? "/dashboard/profile" : "/");
    } catch (error) {
      console.error("Registration error:", error);
      // Firebase sign-up may have worked while the server call failed: the private
      // routes then show the finish-registration form for the signed-in user.
      if (createdUid && auth.currentUser?.uid === createdUid && !registered) {
        navigate("/dashboard/profile");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("image", file);
    setUploading(true);

    try {
      const imgURL = `https://api.imgbb.com/1/upload?key=${import.meta.env.VITE_imgbb_key}`;
      const res = await axios.post(imgURL, formData);
      setDP(res?.data?.data?.display_url || "");
    } catch (err) {
      console.error("Image upload failed:", err);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-4 py-8">
      <div className="w-full max-w-2xl app-surface p-6 sm:p-8">
        <div className="flex items-center gap-2.5 text-navy font-bold text-lg mb-6">
          <span className="w-9 h-9 rounded-md bg-navy text-white grid place-items-center shrink-0">
            <FaHospital aria-hidden="true" />
          </span>
          <span>MediCare</span>
        </div>

        <div className="mb-6">
          <h1 className="app-heading">Create Account</h1>
          <p className="text-sm text-muted mt-1">
            Fill in your details to get started.
          </p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {/* Name & Phone */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="app-field">
              <label htmlFor="reg-name" className="app-label">
                Full Name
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
          </div>

          {/* Email & Photo */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                    value: /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/,
                    message:
                      "Use a valid lowercase email (e.g. name@example.com)",
                  },
                })}
              />
              {errors.email && (
                <p className="app-error-text">{errors.email.message}</p>
              )}
            </div>

            <div className="app-field">
              <label htmlFor="reg-photo" className="app-label">
                Profile Photo
              </label>
              <div className="relative min-h-[42px]">
                <input
                  id="reg-photo"
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  disabled={uploading}
                  className="w-full min-h-[42px] text-xs text-muted file:mr-3 file:py-2.5 file:px-3.5 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-brand file:text-white hover:file:bg-brand-strong file:cursor-pointer file:transition-colors cursor-pointer border border-line rounded-md bg-white flex items-center"
                />

                {uploading && (
                  <div className="absolute inset-0 bg-white/90 flex items-center justify-center rounded-md z-10 border border-line">
                    <span className="text-xs text-brand font-semibold flex items-center gap-1.5">
                      <span className="loading loading-spinner loading-xs" aria-hidden="true"></span>
                      Uploading…
                    </span>
                  </div>
                )}

                {!uploading && dp && (
                  <div className="mt-1 inline-flex items-center gap-1 text-xs text-brand font-semibold">
                    <FaCheckCircle aria-hidden="true" /> Ready
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Passwords - INDEPENDENT VISIBILITY */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="app-field">
              <label htmlFor="reg-password" className="app-label">
                Password
              </label>
              <div className="relative">
                <input
                  id="reg-password"
                  type={showPassword ? "text" : "password"}
                  aria-invalid={Boolean(errors.password)}
                  className="app-input pr-10"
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
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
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
                Confirm Password
              </label>
              <div className="relative">
                <input
                  id="reg-confirm-password"
                  type={showConfirmPassword ? "text" : "password"}
                  aria-invalid={Boolean(errors.confirmPassword)}
                  className="app-input pr-10"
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
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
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
          </div>

          {/* Role Selection */}
          <div className="app-field pt-1">
            <span className="app-label">Account Type</span>
            <div className="grid grid-cols-2 gap-3">
              <label
                className={`relative flex flex-col items-center justify-center py-3 px-4 border rounded-lg cursor-pointer transition-colors focus-within:outline-3 focus-within:outline-[#e19b37] ${
                  role === "doctor"
                    ? "border-brand bg-brand-soft text-navy"
                    : "border-line bg-white text-muted hover:bg-slate-50"
                }`}
              >
                <input
                  type="radio"
                  value="doctor"
                  className="sr-only"
                  {...register("role", { required: "Select type" })}
                />
                <FaUserMd
                  className={`text-lg mb-1 ${
                    role === "doctor" ? "text-brand" : "text-muted"
                  }`}
                  aria-hidden="true"
                />
                <span className="font-semibold text-sm text-ink">Doctor</span>
                {role === "doctor" && (
                  <FaCheckCircle className="absolute top-2 right-2 text-brand text-xs" aria-hidden="true" />
                )}
              </label>

              <label
                className={`relative flex flex-col items-center justify-center py-3 px-4 border rounded-lg cursor-pointer transition-colors focus-within:outline-3 focus-within:outline-[#e19b37] ${
                  role === "patient"
                    ? "border-brand bg-brand-soft text-navy"
                    : "border-line bg-white text-muted hover:bg-slate-50"
                }`}
              >
                <input
                  type="radio"
                  value="patient"
                  className="sr-only"
                  {...register("role", { required: "Select type" })}
                />
                <FaUser
                  className={`text-lg mb-1 ${
                    role === "patient" ? "text-brand" : "text-muted"
                  }`}
                  aria-hidden="true"
                />
                <span className="font-semibold text-sm text-ink">Patient</span>
                {role === "patient" && (
                  <FaCheckCircle className="absolute top-2 right-2 text-brand text-xs" aria-hidden="true" />
                )}
              </label>
            </div>
            {errors.role && (
              <p className="app-error-text">{errors.role.message}</p>
            )}
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isSubmitting}
            className="app-action w-full mt-2"
          >
            {isSubmitting ? (
              <>
                <span className="loading loading-spinner loading-sm" aria-hidden="true"></span>
                <span>Creating account…</span>
              </>
            ) : (
              "Create Account"
            )}
          </button>
        </form>

        <p className="text-center mt-6 text-sm text-muted">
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
