import { useContext, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { FaHospital } from "react-icons/fa";
import { AuthContext } from "../../Context/AuthContext";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useMe from "../../component/Hooks/useMe";
import useT from "../../i18n/useT";
import {
  isValidPhone,
  normalizePhone,
  PHONE_ERROR,
  PHONE_MAX_LENGTH,
} from "../../utils/phone";

const readPendingRegistration = () => {
  try {
    const raw = sessionStorage.getItem("pendingRegistration");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const NOT_INVITED_MESSAGE =
  "আপনার ইমেইলটি এখনো কোনো ডাক্তার অ্যাসিস্ট্যান্ট হিসেবে যোগ করেননি। ডাক্তারকে আপনার ইমেইল যোগ করতে বলুন, তারপর আবার চেষ্টা করুন।";

// Shown when Firebase sign-up worked but the server has no account for the user yet.
const FinishRegistration = () => {
  const { t } = useT();
  const { user, logOut } = useContext(AuthContext);
  const axiosSecure = useAxiosSecure();
  const { refetch } = useMe();
  const pending = useMemo(readPendingRegistration, []);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(() =>
    pending?.notInvited ? NOT_INVITED_MESSAGE : ""
  );
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    defaultValues: {
      name: pending?.name || user?.displayName || "",
      phone: pending?.phone || "",
      role:
        pending?.role === "doctor" || pending?.role === "patient"
          ? pending.role
          : "patient",
    },
  });

  const onSubmit = async ({ role, name, phone }) => {
    setSubmitting(true);
    setError("");
    try {
      await axiosSecure.post("/auth/register", {
        role,
        name,
        phone: normalizePhone(phone) || undefined,
        photoUrl: user?.photoURL || pending?.photoUrl || undefined,
      });
      sessionStorage.removeItem("pendingRegistration");
      await refetch();
    } catch (err) {
      const code = err.response?.data?.error?.code;
      if (code === "already_registered") {
        sessionStorage.removeItem("pendingRegistration");
        await refetch();
        return;
      }
      if (err.response?.status === 403 && code === "not_invited") {
        setError(NOT_INVITED_MESSAGE);
        return;
      }
      setError(err.response?.data?.error?.message || "Could not finish registration. Please try again.");
    } finally {
      setSubmitting(false);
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
          <h1 className="app-heading">{t("Finish registration")}</h1>
          <p className="text-sm text-muted mt-1">
            {t("Your sign-in worked, but your account setup is incomplete. Tell us a little more to continue.")}
          </p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="app-field">
            <label htmlFor="finish-role" className="app-label">
              {t("I am a")}
            </label>
            <select
              id="finish-role"
              aria-invalid={Boolean(errors.role)}
              className="app-input"
              {...register("role", { required: "Select type" })}
            >
              <option value="patient">{t("Patient")}</option>
              <option value="doctor">{t("Doctor")}</option>
            </select>
            {errors.role && <p className="app-error-text">{t(errors.role.message)}</p>}
          </div>

          <div className="app-field">
            <label htmlFor="finish-name" className="app-label">
              {t("Full name")}
            </label>
            <input
              id="finish-name"
              type="text"
              aria-invalid={Boolean(errors.name)}
              className="app-input"
              {...register("name", { required: "Name is required", maxLength: 120 })}
            />
            {errors.name && <p className="app-error-text">{t(errors.name.message)}</p>}
          </div>

          <div className="app-field">
            <label htmlFor="finish-phone" className="app-label">
              {t("Phone")}
            </label>
            <input
              id="finish-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={PHONE_MAX_LENGTH}
              aria-invalid={Boolean(errors.phone)}
              aria-describedby={errors.phone ? "finish-phone-error" : undefined}
              className="app-input"
              {...register("phone", {
                validate: (v) => !v.trim() || isValidPhone(v) || PHONE_ERROR,
              })}
            />
            {errors.phone && (
              <p id="finish-phone-error" className="app-error-text">{t(errors.phone.message)}</p>
            )}
          </div>

          {error && (
            <div className="app-notice app-notice-danger" role="alert">
              {t(error)}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="app-action w-full"
          >
            {submitting ? (
              <>
                <span className="loading loading-spinner loading-sm" aria-hidden="true"></span>
                <span>{t("Completing…")}</span>
              </>
            ) : (
              t("Complete registration")
            )}
          </button>
          <button
            type="button"
            onClick={logOut}
            className="app-action app-action-secondary w-full"
          >
            {t("Sign out")}
          </button>
        </form>
      </div>
    </div>
  );
};

export default FinishRegistration;
