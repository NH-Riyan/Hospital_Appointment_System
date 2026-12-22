import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useForm } from "react-hook-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useFamily, { RELATION_LABELS } from "../../component/Family/useFamily";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from "../../component/UI";
import { apiErrorMessage, dhakaToday } from "../../utils/dhakaDate";

const MAX_MEMBERS = 10;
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
    phone: orNull(v.phone),
    allergies: orNull(v.allergies),
    medicalHistory: orNull(v.medicalHistory),
  };
};

const ageLabel = (dob) => {
  if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return null;
  const [ty, tm, td] = dhakaToday().split("-").map(Number);
  const [by, bm, bd] = dob.split("-").map(Number);
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  if (age < 0) return null;
  if (age === 0) return "Under 1 year";
  return `${age} ${age === 1 ? "year" : "years"}`;
};

const Field = ({ id, label, error, children }) => (
  <div className="app-field">
    <label htmlFor={id} className="app-label">{label}</label>
    {children}
    {error && <p role="alert" className="app-error-text">{error}</p>}
  </div>
);

const FamilyMemberForm = ({ editingMember, onClose, onSaved }) => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const [saveError, setSaveError] = useState("");
  const nameInputRef = useRef(null);
  const today = dhakaToday();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({ defaultValues: toForm(editingMember) });

  const fullNameField = register("fullName", {
    validate: (v) => v.trim().length > 0 || "Full name is required.",
  });

  useEffect(() => {
    reset(toForm(editingMember));
    setSaveError("");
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
    onError: (err) => setSaveError(apiErrorMessage(err, "Could not save this family member.")),
  });

  return (
    <section
      className="app-surface p-5 sm:p-6 space-y-5"
      aria-labelledby="family-form-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-line">
        <h2 id="family-form-title" className="app-section-title">
          {editingMember ? `Edit ${editingMember.fullName}` : "Add family member"}
        </h2>
        <p className="text-[13px] text-muted">
          Required fields are marked below.
        </p>
      </div>

      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-5" noValidate>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="family-full-name" label="Full name *" error={errors.fullName?.message}>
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

          <Field id="family-relation" label="Relation *" error={errors.relation?.message}>
            <select
              id="family-relation"
              className="app-input app-select"
              disabled={save.isPending}
              aria-invalid={errors.relation ? "true" : undefined}
              {...register("relation", {
                required: "Select a relation.",
              })}
            >
              <option value="">Select relation</option>
              {RELATIONS.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </Field>

          <Field id="family-dob" label="Date of birth" error={errors.dob?.message}>
            <input
              id="family-dob"
              type="date"
              max={today}
              className="app-input"
              disabled={save.isPending}
              aria-invalid={errors.dob ? "true" : undefined}
              {...register("dob", {
                validate: (v) => !v || v <= today || "Date of birth cannot be in the future.",
              })}
            />
          </Field>

          <Field id="family-gender" label="Gender">
            <select
              id="family-gender"
              className="app-input app-select"
              disabled={save.isPending}
              {...register("gender")}
            >
              <option value="">Not specified</option>
              {GENDERS.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </Field>

          <Field id="family-blood-group" label="Blood group">
            <select
              id="family-blood-group"
              className="app-input app-select"
              disabled={save.isPending}
              {...register("bloodGroup")}
            >
              <option value="">Not specified</option>
              {BLOOD_GROUPS.map((group) => (
                <option key={group} value={group}>{group}</option>
              ))}
            </select>
          </Field>

          <Field id="family-phone" label="Phone">
            <input
              id="family-phone"
              className="app-input"
              maxLength={20}
              disabled={save.isPending}
              {...register("phone")}
            />
          </Field>
        </div>

        <Field id="family-allergies" label="Allergies">
          <textarea
            id="family-allergies"
            rows={2}
            maxLength={2000}
            className="app-input"
            disabled={save.isPending}
            placeholder="e.g. Penicillin, sulfa drugs, peanuts"
            {...register("allergies")}
          />
        </Field>

        <Field id="family-medical-history" label="Medical history">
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
            Cancel
          </button>
          <button
            type="submit"
            disabled={save.isPending}
            className="app-action"
          >
            {save.isPending ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </section>
  );
};

const PersonRow = ({ person, isSelf, onEdit, onRemove, isRemoving }) => {
  const age = ageLabel(person.dob);
  const details = [age, person.bloodGroup].filter(Boolean);

  return (
    <article className="app-surface p-5 sm:p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
      <div className="min-w-0 space-y-2 flex-1">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h3 className="font-display text-lg font-semibold text-ink break-words">
            {person.fullName}
          </h3>
          <StatusBadge tone="neutral">
            {isSelf ? "You" : RELATION_LABELS[person.relation] || person.relation}
          </StatusBadge>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          {person.patientCode && (
            <span className="font-mono text-ink text-[13px]">{person.patientCode}</span>
          )}
          {details.map((item) => (
            <span key={item} className="tabular-nums">{item}</span>
          ))}
        </div>

        {person.allergies && (
          <p className="text-sm text-ink break-words">
            <span className="font-medium text-muted">Allergies: </span>
            {person.allergies}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {isSelf ? (
          <Link to="/dashboard/profile" className="app-action app-action-secondary app-action-sm">
            Edit in profile
          </Link>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onEdit(person)}
              disabled={isRemoving}
              className="app-action app-action-secondary app-action-sm"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => onRemove(person)}
              disabled={isRemoving}
              className="app-action app-action-danger app-action-sm"
            >
              {isRemoving ? "Removing…" : "Remove"}
            </button>
          </>
        )}
      </div>
    </article>
  );
};

const Family = () => {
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
          title: "Profile kept",
          text: `${member.fullName} has visits, records or lab orders, so the profile is kept.`,
          confirmButtonColor: "#147d78",
        });
        return;
      }
      Swal.fire({
        icon: "error",
        title: "Could not remove",
        text: apiErrorMessage(err, "This family member could not be removed."),
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => setRemovingId(null),
  });

  const confirmRemove = async (member) => {
    if (remove.isPending) return;
    const result = await Swal.fire({
      title: `Remove ${member.fullName}?`,
      text: "This removes the profile from your account.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Remove",
      cancelButtonText: "Cancel",
    });
    if (result.isConfirmed) remove.mutate(member);
  };

  if (isLoading) return <LoadingState label="Loading family members" />;
  if (isError) return <ErrorState title="Failed to load family members" onRetry={refetch} />;

  const addButton = (
    <button
      ref={addBtnRef}
      type="button"
      onClick={openAdd}
      disabled={atLimit}
      className="app-action"
    >
      Add family member
    </button>
  );

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Family"
          description="Book visits and keep records for the people you care for."
          action={
            <div className="flex flex-col sm:items-end gap-1.5">
              {addButton}
              {atLimit && (
                <p className="app-help">You can add up to {MAX_MEMBERS} family members.</p>
              )}
            </div>
          }
        />

        <div className="space-y-4 max-w-3xl">
          {formOpen && (
            <FamilyMemberForm
              editingMember={editingMember}
              onClose={closeForm}
              onSaved={closeForm}
            />
          )}

          {self && <PersonRow person={self} isSelf />}

          {members.length === 0 ? (
            !formOpen && (
              <EmptyState
                title="No family members yet"
                description="Add a child or parent to book visits and keep their records under your account."
                action={
                  <button
                    type="button"
                    onClick={openAdd}
                    className="app-action mt-2"
                  >
                    Add family member
                  </button>
                }
              />
            )
          ) : (
            <ul className="space-y-3" role="list" aria-label="Family members">
              {members.map((member) => (
                <li key={member.id}>
                  <PersonRow
                    person={member}
                    onEdit={openEdit}
                    onRemove={confirmRemove}
                    isRemoving={remove.isPending && removingId === member.id}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};

export default Family;
