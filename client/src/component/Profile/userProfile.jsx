import { useContext, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AuthContext } from "../../Context/AuthContext";
import useT from "../../i18n/useT";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { ErrorState, LoadingState, PageHeader } from "../UI";
import ProfilePhotoEditor from "./ProfilePhotoEditor";
import { apiErrorMessage, dhakaToday } from "../../utils/dhakaDate";
import {
  isValidPhone,
  normalizePhone,
  PHONE_ERROR,
  PHONE_MAX_LENGTH,
} from "../../utils/phone";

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
    phone: orNull(normalizePhone(v.phone)),
    address: orNull(v.address),
    emergencyContactName: orNull(v.emergencyContactName),
    emergencyContactPhone: orNull(normalizePhone(v.emergencyContactPhone)),
    medicalHistory: orNull(v.medicalHistory),
    allergies: orNull(v.allergies),
  };
};

const Field = ({ id, label, error, children }) => (
  <div className="app-field">
    <label htmlFor={id} className="app-label">{label}</label>
    {children}
    {error && <p id={id ? `${id}-error` : undefined} role="alert" className="app-error-text">{error}</p>}
  </div>
);


const formatDob = (dob, lang) => {
  if (!dob) return "";
  const d = new Date(`${dob}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dob;
  return d.toLocaleDateString(lang === "bn" ? "bn-BD" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const ReadRow = ({ label, value, wide = false }) => {
  const { t } = useT();
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <dt className="text-[13px] font-medium text-muted">{label}</dt>
      <dd className={`mt-0.5 text-[15px] break-words whitespace-pre-line ${value ? "text-ink" : "text-muted"}`}>
        {value || t("Not added")}
      </dd>
    </div>
  );
};

const ReadGroup = ({ title, children }) => (
  <section>
    <h3 className="text-[13px] font-semibold text-brand-strong mb-3">{title}</h3>
    <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">{children}</dl>
  </section>
);

const ProfileReadView = ({ profile, email }) => {
  const { t, lang } = useT();
  const gender = GENDERS.find(([v]) => v === profile.gender)?.[1];
  return (
    <div className="space-y-7">
      <ReadGroup title={t("Personal details")}>
        <ReadRow label={t("Date of birth")} value={formatDob(profile.dob, lang)} />
        <ReadRow label={t("Gender")} value={gender ? t(gender) : ""} />
        <ReadRow label={t("Blood group")} value={profile.bloodGroup} />
        <ReadRow label={t("Phone")} value={profile.phone} />
        <ReadRow label={t("Email")} value={email} />
        <ReadRow label={t("Address")} value={profile.address} />
      </ReadGroup>
      <ReadGroup title={t("Emergency contact")}>
        <ReadRow label={t("Emergency contact name")} value={profile.emergencyContactName} />
        <ReadRow label={t("Emergency contact phone")} value={profile.emergencyContactPhone} />
      </ReadGroup>
      <ReadGroup title={t("Health details")}>
        <ReadRow label={t("Medical history")} value={profile.medicalHistory} wide />
        <ReadRow label={t("Allergies")} value={profile.allergies} wide />
      </ReadGroup>
    </div>
  );
};

const UserProfile = () => {
  const { t } = useT();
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
    onError: (err) => setSaveError(apiErrorMessage(err, t("Could not save your profile."))),
  });

  const cancelEdit = () => {
    if (profile) reset(toForm(profile));
    setSaveError("");
    setEditMode(false);
  };

  if (isLoading) return <LoadingState label={t("Loading your profile")} />;
  if (isError || !profile) return <ErrorState title={t("Failed to load your profile")} onRetry={refetch} />;

  const disabled = !editMode || save.isPending;

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content">
        <PageHeader
          title={t("My profile")}
          description={t("Manage your personal and medical details.")}
          action={
            <button
              type="button"
              onClick={() => (editMode ? cancelEdit() : (setSaved(false), setEditMode(true)))}
              className={editMode ? "app-action app-action-secondary" : "app-action"}
            >
              {editMode ? t("Cancel edit") : t("Edit profile")}
            </button>
          }
        />

        <div className="space-y-6">
          <ProfilePhotoEditor />

          <div className="app-surface p-5 sm:p-6">
            <div className="pb-6 mb-6 border-b border-line">
              <h2 className="font-display text-xl font-bold text-ink break-words">{profile.fullName}</h2>
              <p className="mt-1 text-[14px] text-muted">
                {t("Patient ID")}{" "}
                <strong data-testid="patient-code" className="font-semibold text-ink tabular-nums">{profile.patientCode}</strong>
              </p>
            </div>

            {!editMode && <ProfileReadView profile={profile} email={user?.email} />}

            {editMode && (
            <form onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-5" noValidate>
            <Field id="profile-full-name" label={t("Full name")} error={errors.fullName?.message}>
              <input
                id="profile-full-name"
                className={inputClass}
                maxLength={120}
                disabled={disabled}
                aria-invalid={errors.fullName ? "true" : undefined}
                {...register("fullName", { validate: (v) => v.trim().length > 0 || t("Full name is required") })}
              />
            </Field>
            <Field id="profile-email" label={t("Email")}>
              <input id="profile-email" className={inputClass} value={user?.email || ""} disabled readOnly />
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field id="profile-dob" label={t("Date of birth")} error={errors.dob?.message}>
                <input
                  id="profile-dob"
                  type="date"
                  max={dhakaToday()}
                  className={inputClass}
                  disabled={disabled}
                  aria-invalid={errors.dob ? "true" : undefined}
                  {...register("dob", { validate: (v) => !v || v <= dhakaToday() || t("Date of birth cannot be in the future") })}
                />
              </Field>
              <Field id="profile-gender" label={t("Gender")}>
                <select id="profile-gender" className={selectClass} disabled={disabled} {...register("gender")}>
                  <option value="">{t("Not specified")}</option>
                  {GENDERS.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}
                </select>
              </Field>
              <Field id="profile-blood-group" label={t("Blood group")}>
                <select id="profile-blood-group" className={selectClass} disabled={disabled} {...register("bloodGroup")}>
                  <option value="">{t("Not specified")}</option>
                  {BLOOD_GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </Field>
              <Field id="profile-phone" label={t("Phone")} error={errors.phone?.message}>
                <input
                  id="profile-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  className={inputClass}
                  maxLength={PHONE_MAX_LENGTH}
                  disabled={disabled}
                  aria-invalid={errors.phone ? "true" : undefined}
                  aria-describedby={errors.phone ? "profile-phone-error" : undefined}
                  {...register("phone", {
                    validate: (v) => !v.trim() || isValidPhone(v) || t(PHONE_ERROR),
                  })}
                />
              </Field>
              <div className="sm:col-span-2">
                <Field id="profile-address" label={t("Address")} error={errors.address?.message}>
                  <textarea
                    id="profile-address"
                    rows={2}
                    maxLength={300}
                    placeholder={t("House, road, area, city")}
                    className={inputClass}
                    disabled={disabled}
                    aria-invalid={errors.address ? "true" : undefined}
                    {...register("address", {
                      maxLength: {
                        value: 300,
                        message: t("Address must be 300 characters or fewer"),
                      },
                    })}
                  />
                </Field>
              </div>
              <Field id="profile-emergency-name" label={t("Emergency contact name")}>
                <input id="profile-emergency-name" className={inputClass} maxLength={120} disabled={disabled} {...register("emergencyContactName")} />
              </Field>
              <Field id="profile-emergency-phone" label={t("Emergency contact phone")} error={errors.emergencyContactPhone?.message}>
                <input
                  id="profile-emergency-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  className={inputClass}
                  maxLength={PHONE_MAX_LENGTH}
                  disabled={disabled}
                  aria-invalid={errors.emergencyContactPhone ? "true" : undefined}
                  aria-describedby={errors.emergencyContactPhone ? "profile-emergency-phone-error" : undefined}
                  {...register("emergencyContactPhone", {
                    validate: (v) => !v.trim() || isValidPhone(v) || t(PHONE_ERROR),
                  })}
                />
              </Field>
            </div>
            <Field id="profile-medical-history" label={t("Medical history")}>
              <textarea id="profile-medical-history" rows={3} maxLength={2000} className={inputClass} disabled={disabled} {...register("medicalHistory")} />
            </Field>
            <Field id="profile-allergies" label={t("Allergies")}>
              <textarea
                id="profile-allergies"
                rows={3}
                maxLength={2000}
                className={inputClass}
                disabled={disabled}
                placeholder={t("e.g. Penicillin, sulfa drugs, peanuts")}
                aria-describedby="profile-health-help"
                {...register("allergies")}
              />
            </Field>
            <p id="profile-health-help" className="app-help -mt-2">
              {t("Your doctor sees your age, gender, blood group, medical history and allergies during your visit. Separate allergies with commas so medicines can be checked against them.")}
            </p>

            {saveError && <p role="alert" className="app-notice app-notice-danger">{saveError}</p>}

            {editMode && (
              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={save.isPending}
                  className="app-action"
                >
                  {save.isPending ? t("Saving…") : t("Save changes")}
                </button>
              </div>
            )}
          </form>
            )}
            {saved && !editMode && (
              <p role="status" className="app-notice app-notice-success mt-5">{t("Profile saved.")}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default UserProfile;
