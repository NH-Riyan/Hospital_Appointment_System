import { useContext, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { FaHospital } from "react-icons/fa";
import { AuthContext } from "../../Context/AuthContext";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useMe from "../../component/Hooks/useMe";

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
    watch,
    formState: { errors },
  } = useForm({
    defaultValues: {
      name: pending?.name || user?.displayName || "",
      phone: pending?.phone || "",
      role:
        pending?.role === "doctor" ||
        pending?.role === "patient" ||
        pending?.role === "assistant"
          ? pending.role
          : "patient",
    },
  });
  const selectedRole = watch("role");

  const onSubmit = async ({ role, name, phone }) => {
    setSubmitting(true);
    setError("");
    try {
      await axiosSecure.post("/auth/register", {
        role,
        name,
        phone: phone || undefined,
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
          <h1 className="app-heading">Finish registration</h1>
          <p className="text-sm text-muted mt-1">
            Your sign-in worked, but your account setup is incomplete. Tell us a little more to continue.
          </p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="app-field">
            <label htmlFor="finish-role" className="app-label">
              I am a
            </label>
            <select
              id="finish-role"
              aria-invalid={Boolean(errors.role)}
              className="app-input"
              {...register("role", { required: "Select type" })}
            >
              <option value="patient">Patient</option>
              <option value="doctor">Doctor</option>
              <option value="assistant">Assistant</option>
            </select>
            {selectedRole === "assistant" && (
              <p className="app-help">
                Use the email your doctor added. You can only sign up after they add you.
              </p>
            )}
            {errors.role && <p className="app-error-text">{errors.role.message}</p>}
          </div>

          <div className="app-field">
            <label htmlFor="finish-name" className="app-label">
              Full name
            </label>
            <input
              id="finish-name"
              type="text"
              aria-invalid={Boolean(errors.name)}
              className="app-input"
              {...register("name", { required: "Name is required", maxLength: 120 })}
            />
            {errors.name && <p className="app-error-text">{errors.name.message}</p>}
          </div>

          <div className="app-field">
            <label htmlFor="finish-phone" className="app-label">
              Phone
            </label>
            <input
              id="finish-phone"
              type="tel"
              aria-invalid={Boolean(errors.phone)}
              className="app-input"
              {...register("phone", { maxLength: { value: 20, message: "Phone is too long" } })}
            />
            {errors.phone && <p className="app-error-text">{errors.phone.message}</p>}
          </div>

          {error && (
            <div className="app-notice app-notice-danger" role="alert">
              {error}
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
                <span>Completing…</span>
              </>
            ) : (
              "Complete registration"
            )}
          </button>
          <button
            type="button"
            onClick={logOut}
            className="app-action app-action-secondary w-full"
          >
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
};

export default FinishRegistration;
