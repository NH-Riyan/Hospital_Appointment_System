/* eslint-disable react/prop-types */
import { useContext, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AuthContext } from "../../Context/AuthContext";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { ErrorState, LoadingState } from "../UI";
import { apiErrorMessage, dhakaToday } from "../../utils/dhakaDate";

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const GENDERS = [
  ["male", "Male"],
  ["female", "Female"],
  ["other", "Other"],
];

const inputClass =
  "w-full px-4 py-3 rounded-xl bg-white border border-slate-300 text-slate-700 focus:ring-2 focus:ring-indigo-400 outline-none disabled:bg-slate-50 disabled:text-slate-500";

const toForm = (p) => ({
  fullName: p.fullName ?? "",
  dob: p.dob ?? "",
  gender: p.gender ?? "",
  bloodGroup: p.bloodGroup ?? "",
  phone: p.phone ?? "",
  emergencyContactName: p.emergencyContactName ?? "",
  emergencyContactPhone: p.emergencyContactPhone ?? "",
  medicalHistory: p.medicalHistory ?? "",
  allergies: p.allergies ?? "",
});

// Only fields the strict PUT schema allows; blank optional fields become null.
const toPayload = (v) => {
  const orNull = (s) => (s.trim() === "" ? null : s.trim());
  return {
    fullName: v.fullName.trim(),
    dob: v.dob || null,
    gender: v.gender || null,
    bloodGroup: v.bloodGroup || null,
    phone: orNull(v.phone),
    emergencyContactName: orNull(v.emergencyContactName),
    emergencyContactPhone: orNull(v.emergencyContactPhone),
    medicalHistory: orNull(v.medicalHistory),
    allergies: orNull(v.allergies),
  };
};

const Field = ({ label, error, children }) => (
  <div>
    <label className="text-sm text-slate-600 mb-1 block">{label}</label>
    {children}
    {error && <p role="alert" className="text-xs text-red-600 mt-1">{error}</p>}
  </div>
);

const UserProfile = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const { user } = useContext(AuthContext);
  const [editMode, setEditMode] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({ defaultValues: toForm({}) });

  const { data: profile, isLoading, isError, refetch } = useQuery({
    queryKey: ["patientProfile"],
    queryFn: async () => (await axiosSecure.get("/patients/me")).data,
  });

  useEffect(() => {
    if (profile) reset(toForm(profile));
  }, [profile, reset]);

  const save = useMutation({
    mutationFn: async (values) => (await axiosSecure.put("/patients/me", toPayload(values))).data,
    onSuccess: (updated) => {
      queryClient.setQueryData(["patientProfile"], updated);
      queryClient.invalidateQueries({ queryKey: ["me"] });
      reset(toForm(updated));
      setEditMode(false);
      setSaveError("");
      setSaved(true);
    },
    onError: (err) => setSaveError(apiErrorMessage(err, "Could not save your profile.")),
  });

  const cancelEdit = () => {
    if (profile) reset(toForm(profile));
    setSaveError("");
    setEditMode(false);
  };

  if (isLoading) return <LoadingState label="Loading your profile" />;
  if (isError || !profile) return <ErrorState title="Failed to load your profile" onRetry={refetch} />;

  const disabled = !editMode || save.isPending;

  return (
    <div className="relative flex items-center justify-center p-5 overflow-hidden">
      <div className="relative w-full max-w-2xl rounded-3xl border border-white/10 bg-white/70 backdrop-blur-2xl shadow-2xl p-8">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="w-32 h-32 rounded-full overflow-hidden shadow-xl">
            {user?.photoURL ? (
              <img src={user.photoURL} alt="" className="w-full h-full object-cover" />
            ) : (
              <div className="flex items-center justify-center h-full text-slate-400">No Image</div>
            )}
          </div>
          <h2 className="mt-3 text-3xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-slate-500 via-blue-600 to-slate-800">
            {profile.fullName}
          </h2>
          <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-4 py-1.5 text-sm text-teal-800">
            <span>আপনার Patient ID</span>
            <strong data-testid="patient-code" className="font-mono tracking-wide">{profile.patientCode}</strong>
          </div>
          <p className="text-slate-400 text-sm mt-4">Manage your personal and medical details</p>
        </div>

        <div className="flex justify-end mb-6">
          <button
            type="button"
            onClick={() => (editMode ? cancelEdit() : (setSaved(false), setEditMode(true)))}
            className={`px-6 py-2 rounded-full text-sm font-medium transition-all duration-300 shadow-lg hover:scale-105 ${
              editMode ? "bg-red-500/90 text-white hover:bg-red-600" : "bg-gradient-to-r from-indigo-500 via-blue-500 to-teal-400 text-white"
            }`}
          >
            {editMode ? "Cancel Edit" : "Edit Profile"}
          </button>
        </div>

        <form onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-6" noValidate>
          <Field label="Patient ID (read-only)">
            <input className={inputClass} value={profile.patientCode} disabled readOnly />
          </Field>
          <Field label="Full Name" error={errors.fullName?.message}>
            <input
              className={inputClass}
              maxLength={120}
              disabled={disabled}
              {...register("fullName", { validate: (v) => v.trim().length > 0 || "Full name is required" })}
            />
          </Field>
          <Field label="Email">
            <input className={inputClass} value={user?.email || ""} disabled readOnly />
          </Field>
          <div className="grid gap-6 sm:grid-cols-2">
            <Field label="Date of birth" error={errors.dob?.message}>
              <input
                type="date"
                max={dhakaToday()}
                className={inputClass}
                disabled={disabled}
                {...register("dob", { validate: (v) => !v || v <= dhakaToday() || "Date of birth cannot be in the future" })}
              />
            </Field>
            <Field label="Gender">
              <select className={inputClass} disabled={disabled} {...register("gender")}>
                <option value="">Not specified</option>
                {GENDERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <Field label="Blood group">
              <select className={inputClass} disabled={disabled} {...register("bloodGroup")}>
                <option value="">Not specified</option>
                {BLOOD_GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </Field>
            <Field label="Phone">
              <input className={inputClass} maxLength={20} disabled={disabled} {...register("phone")} />
            </Field>
            <Field label="Emergency contact name">
              <input className={inputClass} maxLength={120} disabled={disabled} {...register("emergencyContactName")} />
            </Field>
            <Field label="Emergency contact phone">
              <input className={inputClass} maxLength={20} disabled={disabled} {...register("emergencyContactPhone")} />
            </Field>
          </div>
          <Field label="Medical history">
            <textarea rows={3} maxLength={2000} className={inputClass} disabled={disabled} {...register("medicalHistory")} />
          </Field>
          <Field label="Allergies">
            <textarea rows={3} maxLength={2000} className={inputClass} disabled={disabled} {...register("allergies")} />
          </Field>

          {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}
          {saved && !editMode && <p role="status" className="text-sm text-emerald-700">Profile saved.</p>}

          {editMode && (
            <button
              disabled={save.isPending}
              className="w-full py-3 rounded-xl font-semibold text-white bg-gradient-to-r from-indigo-500 via-blue-500 to-teal-400 hover:opacity-90 transition disabled:opacity-60"
            >
              {save.isPending ? "Saving…" : "Save Changes"}
            </button>
          )}
        </form>
      </div>
    </div>
  );
};

export default UserProfile;
