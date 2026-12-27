import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useForm } from "react-hook-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import Swal from "../../utils/swal";
import useT from "../../i18n/useT";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useFamily, { RELATION_LABELS } from "../../component/Family/useFamily";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from "../../component/UI";
import { apiErrorMessage, dhakaToday } from "../../utils/dhakaDate";
import { getInitials } from "../../utils/doctorName";
import {
  isValidPhone,
  normalizePhone,
  PHONE_ERROR,
  PHONE_MAX_LENGTH,
} from "../../utils/phone";

const MAX_MEMBERS = 10;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const GENDERS = [
  ["male", "Male"],
  ["female", "Female"],
  ["other", "Other"],
];
const RELATIONS = [
  ["father", RELATION_LABELS.father],
  ["mother", RELATION_LABELS.mother],
  ["child", RELATION_LABELS.child],
  ["spouse", RELATION_LABELS.spouse],
  ["sibling", RELATION_LABELS.sibling],
  ["other", RELATION_LABELS.other],
];

const EMPTY_FORM = {
  fullName: "",
  relation: "",
  dob: "",
  gender: "",
  bloodGroup: "",
  phone: "",
  allergies: "",
  medicalHistory: "",
  photoUrl: "",
};

const toForm = (member) =>
  member
    ? {
        fullName: member.fullName ?? "",
        relation: member.relation ?? "",
        dob: member.dob ?? "",
        gender: member.gender ?? "",
        bloodGroup: member.bloodGroup ?? "",
        phone: member.phone ?? "",
        allergies: member.allergies ?? "",
        medicalHistory: member.medicalHistory ?? "",
        photoUrl: member.photoUrl ?? "",
      }
    : { ...EMPTY_FORM };

const toPayload = (v) => {
  const orNull = (s) => {
    const trimmed = (s ?? "").trim();
    return trimmed === "" ? null : trimmed;
  };
  return {
    fullName: v.fullName.trim(),
    relation: v.relation,
    dob: v.dob || null,
    gender: v.gender || null,
    bloodGroup: v.bloodGroup || null,
    phone: orNull(normalizePhone(v.phone)),
    allergies: orNull(v.allergies),
    medicalHistory: orNull(v.medicalHistory),
    photoUrl: orNull(v.photoUrl),
  };
};

const ageLabel = (dob, t) => {
  if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return null;
  const [ty, tm, td] = dhakaToday().split("-").map(Number);
  const [by, bm, bd] = dob.split("-").map(Number);
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  if (age < 0) return null;
  if (age === 0) return t("Under 1 year");
  return age === 1 ? t("{n} year", { n: age }) : t("{n} years", { n: age });
};

const Field = ({ id, label, error, children }) => (
  <div className="app-field">
    <label htmlFor={id} className="app-label">{label}</label>
    {children}
    {error && <p id={id ? `${id}-error` : undefined} role="alert" className="app-error-text">{error}</p>}
  </div>
);

const MemberAvatar = ({ name, photoUrl, sizeClass = "w-16 h-16 text-lg" }) => {
  const { t } = useT();
  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => {
    setPhotoFailed(false);
  }, [photoUrl]);

  const showPhoto = Boolean(photoUrl) && !photoFailed;

  return (
    <div
      className={`${sizeClass} rounded-full overflow-hidden border border-line bg-[#e8f3f2] text-brand flex items-center justify-center shrink-0`}
    >
      {showPhoto ? (
        <img
          src={photoUrl}
          alt={name || t("Profile photo")}
          className="w-full h-full object-cover object-top"
          onError={() => setPhotoFailed(true)}
        />
      ) : (
        <span className="font-display font-bold select-none" aria-hidden="true">
          {getInitials(name)}
        </span>
      )}
    </div>
  );
};

const FamilyMemberForm = ({ editingMember, onClose, onSaved }) => {
  const { t } = useT();
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const [saveError, setSaveError] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const nameInputRef = useRef(null);
  const today = dhakaToday();

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm({ defaultValues: toForm(editingMember) });

  const previewName = watch("fullName");
  const photoUrl = watch("photoUrl");

  const fullNameField = register("fullName", {
    validate: (v) => v.trim().length > 0 || t("Full name is required."),
  });

  useEffect(() => {
    reset(toForm(editingMember));
    setSaveError("");
    setPhotoError("");
    setUploadingPhoto(false);
    nameInputRef.current?.focus();
  }, [editingMember, reset]);

  const save = useMutation({
    mutationFn: async (values) => {
      const payload = toPayload(values);
      if (editingMember) {
        return (await axiosSecure.put(`/patients/family/${editingMember.id}`, payload)).data;
      }
      return (await axiosSecure.post("/patients/family", payload)).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["family"] });
      setSaveError("");
      onSaved();
    },
    onError: (err) => setSaveError(apiErrorMessage(err, t("Could not save this family member."))),
  });

  const isBusy = save.isPending || uploadingPhoto;

  const handlePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || isBusy) return;

    setPhotoError("");

    if (!ALLOWED_TYPES.has(file.type)) {
      setPhotoError(t("Please choose a JPG, PNG, or WebP image."));
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setPhotoError(t("Photo must be 2 MB or smaller."));
      return;
    }

    setUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append("image", file);
      const imgURL = `https://api.imgbb.com/1/upload?key=${import.meta.env.VITE_imgbb_key}`;
      const res = await axios.post(imgURL, formData);
      const uploadedUrl = res?.data?.data?.display_url;

      if (typeof uploadedUrl !== "string" || !uploadedUrl.startsWith("https://")) {
        setPhotoError(t("Image host did not return a valid HTTPS URL."));
        return;
      }

      setValue("photoUrl", uploadedUrl, { shouldDirty: true });
    } catch (err) {
      setPhotoError(apiErrorMessage(err, t("Could not upload photo. Please try again.")));
    } finally {
      setUploadingPhoto(false);
    }
  };

  return (
    <section
      className="app-surface p-5 sm:p-6 space-y-5"
      aria-labelledby="family-form-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-line">
        <h2 id="family-form-title" className="app-section-title">
          {editingMember ? t("Edit {name}", { name: editingMember.fullName }) : t("Add family member")}
        </h2>
        <p className="text-[13px] text-muted">
          {t("Required fields are marked below.")}
        </p>
      </div>

      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-5" noValidate>
        <input type="hidden" {...register("photoUrl")} />

        <div className="space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <MemberAvatar name={previewName} photoUrl={photoUrl} sizeClass="w-20 h-20 text-xl" />

            <div className="min-w-0 flex-1 space-y-2.5">
              <p className="app-help">{t("JPG, PNG or WebP, up to 2 MB.")}</p>
              <div className="flex flex-wrap items-center gap-2.5">
                <label
                  aria-disabled={isBusy ? "true" : undefined}
                  className={`app-action app-action-secondary app-action-sm focus-within:outline-3 focus-within:outline-[#e19b37] ${
                    isBusy ? "pointer-events-none opacity-60" : ""
                  }`}
                >
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={isBusy}
                    onChange={handlePhotoChange}
                    className="sr-only"
                  />
                  <span>{uploadingPhoto ? t("Uploading…") : t("Choose photo")}</span>
                </label>

                {photoUrl && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setValue("photoUrl", "", { shouldDirty: true });
                      setPhotoError("");
                    }}
                    className="app-action app-action-danger app-action-sm"
                  >
                    {t("Remove photo")}
                  </button>
                )}
              </div>
            </div>
          </div>

          {photoError && (
            <p role="alert" className="app-error-text">
              {photoError}
            </p>
          )}
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="family-full-name" label={`${t("Full name")} *`} error={errors.fullName?.message}>
            <input
              id="family-full-name"
              className="app-input"
              maxLength={120}
              disabled={save.isPending}
              aria-invalid={errors.fullName ? "true" : undefined}
              {...fullNameField}
              ref={(el) => {
                fullNameField.ref(el);
                nameInputRef.current = el;
              }}
            />
          </Field>

          <Field id="family-relation" label={`${t("Relation")} *`} error={errors.relation?.message}>
            <select
              id="family-relation"
              className="app-input app-select"
              disabled={save.isPending}
              aria-invalid={errors.relation ? "true" : undefined}
              {...register("relation", {
                required: t("Select a relation."),
              })}
            >
              <option value="">{t("Select relation")}</option>
              {RELATIONS.map(([value, label]) => (
                <option key={value} value={value}>{t(label)}</option>
              ))}
            </select>
          </Field>

          <Field id="family-dob" label={t("Date of birth")} error={errors.dob?.message}>
            <input
              id="family-dob"
              type="date"
              max={today}
              className="app-input"
              disabled={save.isPending}
              aria-invalid={errors.dob ? "true" : undefined}
              {...register("dob", {
                validate: (v) => !v || v <= today || t("Date of birth cannot be in the future."),
              })}
            />
          </Field>

          <Field id="family-gender" label={t("Gender")}>
            <select
              id="family-gender"
              className="app-input app-select"
              disabled={save.isPending}
              {...register("gender")}
            >
              <option value="">{t("Not specified")}</option>
              {GENDERS.map(([value, label]) => (
                <option key={value} value={value}>{t(label)}</option>
              ))}
            </select>
          </Field>

          <Field id="family-blood-group" label={t("Blood group")}>
            <select
              id="family-blood-group"
              className="app-input app-select"
              disabled={save.isPending}
              {...register("bloodGroup")}
            >
              <option value="">{t("Not specified")}</option>
              {BLOOD_GROUPS.map((group) => (
                <option key={group} value={group}>{group}</option>
              ))}
            </select>
          </Field>

          <Field id="family-phone" label={t("Phone")} error={errors.phone?.message}>
            <input
              id="family-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              className="app-input"
              maxLength={PHONE_MAX_LENGTH}
              disabled={save.isPending}
              aria-invalid={errors.phone ? "true" : undefined}
              aria-describedby={errors.phone ? "family-phone-error" : undefined}
              {...register("phone", {
                validate: (v) => !v.trim() || isValidPhone(v) || t(PHONE_ERROR),
              })}
            />
          </Field>
        </div>

        <Field id="family-allergies" label={t("Allergies")}>
          <textarea
            id="family-allergies"
            rows={2}
            maxLength={2000}
            className="app-input"
            disabled={save.isPending}
            placeholder={t("e.g. Penicillin, sulfa drugs, peanuts")}
            {...register("allergies")}
          />
        </Field>

        <Field id="family-medical-history" label={t("Medical history")}>
          <textarea
            id="family-medical-history"
            rows={3}
            maxLength={2000}
            className="app-input"
            disabled={save.isPending}
            {...register("medicalHistory")}
          />
        </Field>

        {saveError && <p role="alert" className="app-notice app-notice-danger">{saveError}</p>}

        <div className="flex flex-wrap justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={save.isPending}
            className="app-action app-action-secondary"
          >
            {t("Cancel")}
          </button>
          <button
            type="submit"
            disabled={isBusy}
            className="app-action"
          >
            {save.isPending ? t("Saving…") : t("Save")}
          </button>
        </div>
      </form>
    </section>
  );
};

const PersonCard = ({ person, isSelf, onEdit, onRemove, isRemoving }) => {
  const { t } = useT();
  const age = ageLabel(person.dob, t);

  return (
    <article className="app-surface p-5 flex flex-col gap-4 h-full">
      <div className="flex flex-col items-center text-center gap-2.5 min-w-0">
        <MemberAvatar name={person.fullName} photoUrl={person.photoUrl} sizeClass="w-20 h-20 text-xl" />
        <div className="min-w-0 space-y-1.5 flex flex-col items-center">
          <h3 className="font-display text-[17px] font-semibold text-ink leading-snug break-words">
            {person.fullName}
          </h3>
          <StatusBadge tone="neutral">
            {isSelf ? t("You") : t(RELATION_LABELS[person.relation] || person.relation)}
          </StatusBadge>
        </div>
      </div>

      <dl className="grid grid-cols-3 gap-2 rounded-[12px] bg-[#f3f6f5] p-3">
        <div className="min-w-0">
          <dt className="text-[12px] text-muted leading-tight">{t("Patient ID")}</dt>
          <dd className={`mt-0.5 font-semibold text-ink leading-snug break-all ${person.patientCode ? "tabular-nums text-[14px]" : "text-[14px]"}`}>
            {person.patientCode || "—"}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[12px] text-muted leading-tight">{t("Age")}</dt>
          <dd className="mt-0.5 text-[14px] font-semibold text-ink tabular-nums leading-snug break-words">
            {age || "—"}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[12px] text-muted leading-tight">{t("Blood group")}</dt>
          <dd className="mt-0.5 text-[14px] font-semibold text-ink tabular-nums leading-snug">
            {person.bloodGroup || "—"}
          </dd>
        </div>
      </dl>

      {person.allergies && (
        <p className="text-sm text-ink break-words">
          <span className="font-medium text-muted">{t("Allergies:")} </span>
          {person.allergies}
        </p>
      )}

      <div className="mt-auto pt-3 border-t border-line flex items-center justify-between gap-2">
        {isSelf ? (
          <Link to="/dashboard/profile" className="app-action app-action-secondary app-action-sm w-full">
            {t("Edit in profile")}
          </Link>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onEdit(person)}
              disabled={isRemoving}
              className="app-action app-action-secondary app-action-sm"
            >
              {t("Edit")}
            </button>
            <button
              type="button"
              onClick={() => onRemove(person)}
              disabled={isRemoving}
              className="app-action app-action-danger app-action-sm"
            >
              {isRemoving ? t("Removing…") : t("Remove")}
            </button>
          </>
        )}
      </div>
    </article>
  );
};

const Family = () => {
  const { t } = useT();
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const { self, members, isLoading, isError, refetch } = useFamily();
  const [formOpen, setFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [removingId, setRemovingId] = useState(null);
  const addBtnRef = useRef(null);

  const atLimit = members.length >= MAX_MEMBERS;

  const openAdd = () => {
    if (atLimit) return;
    setEditingMember(null);
    setFormOpen(true);
  };

  const openEdit = (member) => {
    setEditingMember(member);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingMember(null);
    addBtnRef.current?.focus();
  };

  const remove = useMutation({
    mutationFn: async (member) => axiosSecure.delete(`/patients/family/${member.id}`),
    onMutate: (member) => setRemovingId(member.id),
    onSuccess: (_data, member) => {
      queryClient.invalidateQueries({ queryKey: ["family"] });
      if (editingMember?.id === member.id) {
        setFormOpen(false);
        setEditingMember(null);
      }
    },
    onError: (err, member) => {
      const code = err?.response?.data?.error?.code;
      if (err?.response?.status === 409 && code === "member_has_history") {
        Swal.fire({
          icon: "info",
          title: t("Profile kept"),
          text: t("{name} has visits, records or lab orders, so the profile is kept.", { name: member.fullName }),
          confirmButtonColor: "#147d78",
        });
        return;
      }
      Swal.fire({
        icon: "error",
        title: t("Could not remove"),
        text: apiErrorMessage(err, t("This family member could not be removed.")),
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => setRemovingId(null),
  });

  const confirmRemove = async (member) => {
    if (remove.isPending) return;
    const result = await Swal.fire({
      title: t("Remove {name}?", { name: member.fullName }),
      text: t("This removes the profile from your account."),
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: t("Remove"),
      cancelButtonText: t("Cancel"),
    });
    if (result.isConfirmed) remove.mutate(member);
  };

  if (isLoading) return <LoadingState label={t("Loading family members")} />;
  if (isError) return <ErrorState title={t("Failed to load family members")} onRetry={refetch} />;

  const addButton = (
    <button
      ref={addBtnRef}
      type="button"
      onClick={openAdd}
      disabled={atLimit}
      className="app-action"
    >
      {t("Add family member")}
    </button>
  );

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title={t("Family")}
          description={t("Book visits and keep records for the people you care for.")}
          action={
            <div className="flex flex-col sm:items-end gap-1.5">
              {addButton}
              {atLimit && (
                <p className="app-help">{t("You can add up to {max} family members.", { max: MAX_MEMBERS })}</p>
              )}
            </div>
          }
        />

        <div className="space-y-4">
          {formOpen && (
            <FamilyMemberForm
              editingMember={editingMember}
              onClose={closeForm}
              onSaved={closeForm}
            />
          )}

          {(self || members.length > 0) && (
            <ul
              className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
              role="list"
              aria-label={t("Family members")}
            >
              {self && (
                <li>
                  <PersonCard person={self} isSelf />
                </li>
              )}
              {members.map((member) => (
                <li key={member.id}>
                  <PersonCard
                    person={member}
                    onEdit={openEdit}
                    onRemove={confirmRemove}
                    isRemoving={remove.isPending && removingId === member.id}
                  />
                </li>
              ))}
            </ul>
          )}

          {members.length === 0 && !formOpen && (
            <EmptyState
              title={t("No family members yet")}
              description={t("Add a child or parent to book visits and keep their records under your account.")}
              action={
                <button
                  type="button"
                  onClick={openAdd}
                  className="app-action mt-2"
                >
                  {t("Add family member")}
                </button>
              }
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default Family;
