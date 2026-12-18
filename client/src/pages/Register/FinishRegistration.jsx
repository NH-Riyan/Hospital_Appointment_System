import { useContext, useState } from "react";
import { useForm } from "react-hook-form";
import { FaHospital } from "react-icons/fa";
import { AuthContext } from "../../Context/AuthContext";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useMe from "../../component/Hooks/useMe";

// Shown when Firebase sign-up worked but the server has no account for the user yet.
const FinishRegistration = () => {
  const { user, logOut } = useContext(AuthContext);
  const axiosSecure = useAxiosSecure();
  const { refetch } = useMe();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ defaultValues: { name: user?.displayName || "", phone: "", role: "patient" } });

  const onSubmit = async ({ role, name, phone }) => {
    setSubmitting(true);
    setError("");
    try {
      await axiosSecure.post("/auth/register", {
        role,
        name,
        phone: phone || undefined,
        photoUrl: user?.photoURL || undefined,
      });
      await refetch();
    } catch (err) {
      if (err.response?.data?.error?.code === "already_registered") {
        await refetch();
        return;
      }
      setError(err.response?.data?.error?.message || "Could not finish registration. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-100 p-8">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-3 bg-sky-50 text-sky-600 rounded-xl">
            <FaHospital className="text-2xl" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Finish registration</h1>
        </div>
        <p className="text-slate-500 text-sm mb-6">
          Your sign-in worked, but your account setup is incomplete. Tell us a little more to continue.
        </p>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">I am a</label>
            <select
              className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 outline-none focus:border-sky-500"
              {...register("role", { required: "Select type" })}
            >
              <option value="patient">Patient</option>
              <option value="doctor">Doctor</option>
            </select>
            {errors.role && <p className="text-red-500 text-xs mt-1.5">{errors.role.message}</p>}
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">Full name</label>
            <input
              type="text"
              className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 outline-none focus:border-sky-500"
              {...register("name", { required: "Name is required", maxLength: 120 })}
            />
            {errors.name && <p className="text-red-500 text-xs mt-1.5">{errors.name.message}</p>}
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">Phone</label>
            <input
              type="tel"
              className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 outline-none focus:border-sky-500"
              {...register("phone", { maxLength: { value: 20, message: "Phone is too long" } })}
            />
            {errors.phone && <p className="text-red-500 text-xs mt-1.5">{errors.phone.message}</p>}
          </div>

          {error && <p className="text-red-500 text-sm">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 bg-gradient-to-r from-sky-600 to-teal-600 text-white font-bold rounded-xl disabled:opacity-70"
          >
            {submitting ? <span className="loading loading-infinity loading-md"></span> : "Complete registration"}
          </button>
          <button type="button" onClick={logOut} className="w-full text-sm text-slate-500 hover:text-sky-600">
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
};

export default FinishRegistration;
