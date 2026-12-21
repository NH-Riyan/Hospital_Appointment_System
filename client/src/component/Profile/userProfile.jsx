import { useContext, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AuthContext } from "../../Context/AuthContext";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { ErrorState, LoadingState, PageHeader } from "../UI";
import ProfilePhotoEditor from "./ProfilePhotoEditor";
import { apiErrorMessage, dhakaToday } from "../../utils/dhakaDate";

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const GENDERS = [
  ["male", "Male"],
  ["female", "Female"],
  ["other", "Other"],
];

const inputClass = "app-input";
const selectClass = "app-input app-select";

const toForm = (p) => ({
  fullName: p.fullName ?? "",
  dob: p.dob ?? "",
  gender: p.gender ?? "",
  bloodGroup: p.bloodGroup ?? "",
  phone: p.phone ?? "",
  address: p.address ?? "",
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
    address: orNull(v.address),
    emergencyContactName: orNull(v.emergencyContactName),
    emergencyContactPhone: orNull(v.emergencyContactPhone),
    medicalHistory: orNull(v.medicalHistory),
    allergies: orNull(v.allergies),
  };
};

const Field = ({ id, label, error, children }) => (
  <div className="app-field">
    <label htmlFor={id} className="app-label">{label}</label>
    {children}
    {error && <p role="alert" className="app-error-text">{error}</p>}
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
    <div className="bg-canvas min-h-screen">
      <div className="app-content">
        <PageHeader
          title="My profile"
          description="Manage your personal and medical details."
          action={
            <button
              type="button"
              onClick={() => (editMode ? cancelEdit() : (setSaved(false), setEditMode(true)))}
              className={editMode ? "app-action app-action-secondary" : "app-action"}
            >
              {editMode ? "Cancel edit" : "Edit profile"}
            </button>
          }
        />

        <div className="space-y-6 max-w-3xl">
          <ProfilePhotoEditor />

          <div className="app-surface p-5 sm:p-6">
            <div className="pb-6 mb-6 border-b border-line">
              <h2 className="font-display text-xl font-bold text-ink break-words">{profile.fullName}</h2>
              <div className="app-panel-soft mt-2.5 inline-flex items-center gap-2 px-3.5 py-1.5 text-sm text-navy">
                <span>Your Patient ID</span>
                <strong data-testid="patient-code" className="font-mono tracking-wide">{profile.patientCode}</strong>
              </div>
            </div>

            <form onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-5" noValidate>
            <Field id="profile-patient-code" label="Patient ID (read-only)">
              <input id="profile-patient-code" className={inputClass} value={profile.patientCode} disabled readOnly />
            </Field>
            <Field id="profile-full-name" label="Full name" error={errors.fullName?.message}>
              <input
                id="profile-full-name"
                className={inputClass}
                maxLength={120}
                disabled={disabled}
                aria-invalid={errors.fullName ? "true" : undefined}
                {...register("fullName", { validate: (v) => v.trim().length > 0 || "Full name is required" })}
              />
            </Field>
            <Field id="profile-email" label="Email">
              <input id="profile-email" className={inputClass} value={user?.email || ""} disabled readOnly />
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field id="profile-dob" label="Date of birth" error={errors.dob?.message}>
                <input
                  id="profile-dob"
                  type="date"
                  max={dhakaToday()}
                  className={inputClass}
                  disabled={disabled}
                  aria-invalid={errors.dob ? "true" : undefined}
                  {...register("dob", { validate: (v) => !v || v <= dhakaToday() || "Date of birth cannot be in the future" })}
                />
              </Field>
              <Field id="profile-gender" label="Gender">
                <select id="profile-gender" className={selectClass} disabled={disabled} {...register("gender")}>
                  <option value="">Not specified</option>
                  {GENDERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </Field>
              <Field id="profile-blood-group" label="Blood group">
                <select id="profile-blood-group" className={selectClass} disabled={disabled} {...register("bloodGroup")}>
                  <option value="">Not specified</option>
                  {BLOOD_GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </Field>
              <Field id="profile-phone" label="Phone">
                <input id="profile-phone" className={inputClass} maxLength={20} disabled={disabled} {...register("phone")} />
              </Field>
              <div className="sm:col-span-2">
                <Field id="profile-address" label="Address" error={errors.address?.message}>
                  <textarea
                    id="profile-address"
                    rows={2}
                    maxLength={300}
                    placeholder="House, road, area, city"
                    className={inputClass}
                    disabled={disabled}
                    aria-invalid={errors.address ? "true" : undefined}
                    {...register("address", {
                      maxLength: {
                        value: 300,
                        message: "Address must be 300 characters or fewer",
                      },
                    })}
                  />
                </Field>
              </div>
              <Field id="profile-emergency-name" label="Emergency contact name">
                <input id="profile-emergency-name" className={inputClass} maxLength={120} disabled={disabled} {...register("emergencyContactName")} />
              </Field>
              <Field id="profile-emergency-phone" label="Emergency contact phone">
                <input id="profile-emergency-phone" className={inputClass} maxLength={20} disabled={disabled} {...register("emergencyContactPhone")} />
              </Field>
            </div>
            <Field id="profile-medical-history" label="Medical history">
              <textarea id="profile-medical-history" rows={3} maxLength={2000} className={inputClass} disabled={disabled} {...register("medicalHistory")} />
            </Field>
            <Field id="profile-allergies" label="Allergies">
              <textarea
                id="profile-allergies"
                rows={3}
                maxLength={2000}
                className={inputClass}
                disabled={disabled}
                placeholder="e.g. Penicillin, sulfa drugs, peanuts"
                aria-describedby="profile-health-help"
                {...register("allergies")}
              />
            </Field>
            <p id="profile-health-help" className="app-help -mt-2">
              Your doctor sees your age, gender, blood group, medical history and allergies during your visit.
              Separate allergies with commas so medicines can be checked against them.
            </p>

            {saveError && <p role="alert" className="app-notice app-notice-danger">{saveError}</p>}
            {saved && !editMode && <p role="status" className="app-notice app-notice-success">Profile saved.</p>}

            {editMode && (
              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={save.isPending}
                  className="app-action"
                >
                  {save.isPending ? "Saving…" : "Save changes"}
                </button>
              </div>
            )}
          </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default UserProfile;
