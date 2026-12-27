import { useContext, useEffect, useId, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import { HiOutlinePlus } from "react-icons/hi2";
import { AuthContext } from "../../Context/AuthContext";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useMe from "../../component/Hooks/useMe";
import DoctorMultiPicker from "../../component/Admin/DoctorMultiPicker";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
import { apiErrorMessage } from "../../utils/dhakaDate";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Matches the server: one assistant works for at most 3 doctors.
const MAX_DOCTORS_PER_ASSISTANT = 3;

const ACCOUNT_TYPES = [
  {
    value: "staff",
    title: "Lab staff",
    description: "Lab orders, report upload and report history only.",
  },
  {
    value: "assistant",
    title: "Assistant",
    description: "Appointment lists of up to 3 doctors only.",
  },
  {
    value: "admin",
    title: "Admin",
    description: "Everything. Needs your password to add.",
  },
];

const TYPE_LABEL = {
  staff: "Lab staff",
  assistant: "Assistant",
  admin: "Admin",
};

const SUBMIT_LABEL = {
  staff: "Add lab staff",
  assistant: "Add assistant",
  admin: "Add admin",
};

const FILTER_TABS = [
  ["all", "All"],
  ["staff", "Lab staff"],
  ["assistant", "Assistants"],
  ["admin", "Admins"],
];

const EMPTY_FILTER_TITLE = {
  staff: "No lab staff yet.",
  assistant: "No assistants yet.",
  admin: "No admins yet.",
};

function formatAssistantDoctors(doctors) {
  const names = Array.isArray(doctors)
    ? doctors.map((d) => d?.name).filter(Boolean)
    : [];
  return names.length > 0 ? `For ${names.join(", ")}` : "No doctor yet";
}

const addedDateFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dhaka",
  day: "numeric",
  month: "short",
  year: "numeric",
});

function formatAddedDate(isoStr) {
  if (!isoStr) return "—";
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return "—";
  return addedDateFmt.format(dt);
}

function addStaffErrorMessage(err) {
  const status = err?.response?.status;
  const code = err?.response?.data?.error?.code;
  if (code === "assistant_limit") {
    return "বাছাই করা একজন ডাক্তারের আগে থেকেই ৫ জন অ্যাসিস্ট্যান্ট আছে। অন্য ডাক্তার বেছে নিন।";
  }
  if (code === "doctor_not_found") {
    return "এই ডাক্তারকে পাওয়া যায়নি। তালিকা থেকে আবার বেছে নিন।";
  }
  if (code === "reauth_required") {
    return "পাসওয়ার্ড নিশ্চিত করা হয়নি। আবার চেষ্টা করুন।";
  }
  if (status === 409 || code === "email_in_use") {
    return "এই ইমেইলে আগে থেকেই একটা অ্যাকাউন্ট আছে। অন্য ইমেইল দিন।";
  }
  if (status === 400) {
    return "নাম আর সঠিক ইমেইল দিন।";
  }
  if (status === 503 || code === "accounts_unavailable") {
    return "এই সার্ভারে এখন স্টাফ অ্যাকাউন্ট তৈরি করা যাচ্ছে না।";
  }
  return apiErrorMessage(err, "কিছু একটা ভুল হয়েছে। আবার চেষ্টা করুন।");
}

const Staff = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  // A chosen doctor was removed meanwhile: reload the list so the picker drops them.
  const refreshDoctorsIfGone = (err) => {
    if (err?.response?.data?.error?.code === "doctor_not_found") {
      queryClient.invalidateQueries({ queryKey: ["adminStaffDoctors"] });
    }
  };
  const { resetPassword, confirmPassword } = useContext(AuthContext);
  const { me } = useMe();

  const accountTypeName = useId();
  const nameId = useId();
  const emailId = useId();

  const [type, setType] = useState("staff");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [doctorIds, setDoctorIds] = useState([]);
  const [filter, setFilter] = useState("all");
  const [submitting, setSubmitting] = useState(false);
  const [formNotice, setFormNotice] = useState(null);

  const [actingId, setActingId] = useState(null);
  const [sendingId, setSendingId] = useState(null);

  const askPassword = async (reason) => {
    const result = await Swal.fire({
      title: "Confirm your password",
      text: reason,
      input: "password",
      inputAttributes: { autocomplete: "current-password" },
      showCancelButton: true,
      confirmButtonText: "Confirm",
      cancelButtonText: "Cancel",
      confirmButtonColor: "#147d78",
      cancelButtonColor: "#52686d",
      preConfirm: async (value) => {
        if (!value) {
          Swal.showValidationMessage("Enter your password.");
          return false;
        }
        try {
          await confirmPassword(value);
          return true;
        } catch (err) {
          const code = err?.code;
          if (
            code === "auth/wrong-password" ||
            code === "auth/invalid-credential"
          ) {
            Swal.showValidationMessage("That password is not right.");
          } else if (code === "auth/too-many-requests") {
            Swal.showValidationMessage(
              "Too many tries. Wait a moment and try again.",
            );
          } else {
            Swal.showValidationMessage(
              "Could not check the password. Try again.",
            );
          }
          return false;
        }
      },
    });
    return Boolean(result.isConfirmed);
  };

  const {
    data: staff = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["adminStaff"],
    queryFn: async () => (await axiosSecure.get("/admin/staff")).data,
  });

  const {
    data: doctorsData,
    isLoading: doctorsLoading,
    isError: doctorsError,
  } = useQuery({
    queryKey: ["adminStaffDoctors"],
    enabled: type === "assistant",
    // The server sends at most 100 doctors a page, so read every page.
    queryFn: async () => {
      const items = [];
      for (let page = 1; page <= 50; page += 1) {
        const data = (
          await axiosSecure.get(`/admin/doctors?status=approved&limit=100&page=${page}`)
        ).data;
        items.push(...(data?.items || []));
        if (items.length >= (data?.total ?? 0) || !data?.items?.length) break;
      }
      return { items };
    },
  });
  const approvedDoctors = useMemo(() => doctorsData?.items || [], [doctorsData]);

  // Drop chosen doctors who are no longer approved, so "3 of 3" never counts someone not shown.
  useEffect(() => {
    if (doctorsLoading || doctorsError || !doctorsData) return;
    const approvedIds = new Set(approvedDoctors.map((d) => String(d.id)));
    setDoctorIds((ids) => {
      const kept = ids.filter((id) => approvedIds.has(String(id)));
      return kept.length === ids.length ? ids : kept;
    });
  }, [approvedDoctors, doctorsData, doctorsLoading, doctorsError]);

  const counts = {
    all: staff.length,
    staff: staff.filter((m) => m.role === "staff").length,
    assistant: staff.filter((m) => m.role === "assistant").length,
    admin: staff.filter((m) => m.role === "admin").length,
  };
  const filteredStaff =
    filter === "all" ? staff : staff.filter((m) => m.role === filter);

  const toggleMutation = useMutation({
    mutationFn: async ({ id, isActive }) => {
      try {
        return (await axiosSecure.patch(`/admin/staff/${id}`, { isActive })).data;
      } catch (err) {
        if (err?.response?.data?.error?.code === "reauth_required") {
          const reauthed = await askPassword(
            "Enter the password you sign in with to continue.",
          );
          if (!reauthed) {
            const cancelled = new Error("reauth_cancelled");
            cancelled.isReauthCancelled = true;
            throw cancelled;
          }
          return (await axiosSecure.patch(`/admin/staff/${id}`, { isActive }))
            .data;
        }
        throw err;
      }
    },
    onMutate: ({ id }) => setActingId(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["adminStaff"] });
    },
    onError: (err) => {
      if (err?.isReauthCancelled) return;
      Swal.fire({
        icon: "error",
        title: "Could not update the account",
        text: apiErrorMessage(err, "কিছু একটা ভুল হয়েছে। আবার চেষ্টা করুন।"),
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => setActingId(null),
  });

  const handleAddStaff = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const selectedType = type;
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const selectedDoctorIds = doctorIds;

    if (!trimmedName || !EMAIL_PATTERN.test(trimmedEmail)) {
      setFormNotice({
        tone: "danger",
        text: "নাম আর সঠিক ইমেইল দিন।",
      });
      return;
    }

    if (selectedType === "assistant" && selectedDoctorIds.length === 0) {
      setFormNotice({
        tone: "danger",
        text: `Choose 1 to ${MAX_DOCTORS_PER_ASSISTANT} doctors for this assistant.`,
      });
      return;
    }

    if (selectedType === "admin") {
      const confirmed = await askPassword(
        "To add an admin, enter the password you sign in with.",
      );
      if (!confirmed) return;
    }

    setSubmitting(true);
    setFormNotice(null);

    const payload = {
      type: selectedType,
      name: trimmedName,
      email: trimmedEmail,
    };
    if (selectedType === "assistant") {
      payload.doctorIds = selectedDoctorIds;
    }

    let created;
    try {
      created = (await axiosSecure.post("/admin/staff", payload)).data;
    } catch (err) {
      if (err?.response?.data?.error?.code === "reauth_required") {
        const reauthed = await askPassword(
          selectedType === "admin"
            ? "To add an admin, enter the password you sign in with."
            : "Enter the password you sign in with to continue.",
        );
        if (!reauthed) {
          setSubmitting(false);
          return;
        }
        try {
          created = (await axiosSecure.post("/admin/staff", payload)).data;
        } catch (retryErr) {
          refreshDoctorsIfGone(retryErr);
          setFormNotice({
            tone: "danger",
            text: addStaffErrorMessage(retryErr),
          });
          setSubmitting(false);
          return;
        }
      } else {
        refreshDoctorsIfGone(err);
        setFormNotice({
          tone: "danger",
          text: addStaffErrorMessage(err),
        });
        setSubmitting(false);
        return;
      }
    }

    const createdName = created?.name || trimmedName;
    const createdEmail = created?.email || trimmedEmail;
    const createdRole = created?.role || selectedType;
    const doctorNames = (
      created?.doctors?.length
        ? created.doctors
        : approvedDoctors.filter((d) =>
            selectedDoctorIds.map(String).includes(String(d.id)),
          )
    )
      .map((d) => d.name)
      .join(", ");
    const roleSummary =
      createdRole === "assistant"
        ? doctorNames
          ? `an assistant for ${doctorNames}`
          : "an assistant"
        : createdRole === "admin"
          ? "an admin"
          : "lab staff";

    setName("");
    setEmail("");
    setDoctorIds([]);
    setType("staff");
    queryClient.invalidateQueries({ queryKey: ["adminStaff"] });

    try {
      await resetPassword(createdEmail);
      setFormNotice({
        tone: "success",
        text: `Added ${createdName} as ${roleSummary}. We sent a 'set your password' email to ${createdEmail}. They sign in with that email after setting a password.`,
      });
    } catch {
      setFormNotice({
        tone: "warning",
        text: "Account created, but the email could not be sent. Use 'Send link again'.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendLink = async (member) => {
    if (sendingId) return;
    setSendingId(member.id);
    try {
      await resetPassword(member.email);
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: "Link sent",
        text: `Sent to ${member.email}. Ask them to check the inbox and spam folder.`,
        showConfirmButton: false,
        timer: 4000,
        timerProgressBar: true,
      });
    } catch {
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "error",
        title: "Could not send the link",
        text: "Try again in a moment.",
        showConfirmButton: false,
        timer: 5000,
        timerProgressBar: true,
      });
    } finally {
      setSendingId(null);
    }
  };

  const handleToggle = async (member) => {
    if (toggleMutation.isPending) return;
    if (!member.isActive) {
      if (member.role === "admin") {
        const confirmed = await askPassword(
          `To enable ${member.name}, enter the password you sign in with.`,
        );
        if (!confirmed) return;
      }
      toggleMutation.mutate({ id: member.id, isActive: true });
      return;
    }

    const result = await Swal.fire({
      title: `Disable ${
        member.role === "admin"
          ? "admin"
          : member.role === "assistant"
            ? "assistant"
            : "staff"
      } account?`,
      text: `Disable ${member.name}? They will be signed out and cannot sign in until you enable them again.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Disable",
      cancelButtonText: "Cancel",
    });

    if (!result.isConfirmed) return;

    if (member.role === "admin") {
      const confirmed = await askPassword(
        `To disable ${member.name}, enter the password you sign in with.`,
      );
      if (!confirmed) return;
    }

    toggleMutation.mutate({ id: member.id, isActive: false });
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Staff"
          description="Add lab staff, doctors' assistants and other admins. Each person gets an email to set their own password."
        />

        {/* Add staff form */}
        <section className="app-surface p-5 sm:p-6 space-y-4">
          <h2 className="app-section-title">Add staff</h2>
          <form onSubmit={handleAddStaff} className="space-y-4" noValidate>
            <fieldset className="space-y-2" disabled={submitting}>
              <legend className="app-label">Account type</legend>
              <div className="grid gap-3 sm:grid-cols-3">
                {ACCOUNT_TYPES.map((option) => {
                  const selected = type === option.value;
                  return (
                    <label
                      key={option.value}
                      className={`rounded-2xl border p-4 cursor-pointer transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand ${
                        selected
                          ? "border-brand bg-brand-soft"
                          : "border-line bg-surface"
                      }`}
                    >
                      <input
                        type="radio"
                        name={accountTypeName}
                        value={option.value}
                        checked={selected}
                        onChange={() => {
                          setType(option.value);
                          if (formNotice?.tone === "danger") setFormNotice(null);
                        }}
                        className="sr-only peer"
                      />
                      <span className="block text-sm font-semibold text-ink">
                        {option.title}
                      </span>
                      <span className="mt-1 block text-xs text-muted">
                        {option.description}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div
              className={`grid grid-cols-1 gap-3 items-end ${
                type === "assistant"
                  ? "sm:grid-cols-2"
                  : "sm:grid-cols-[1fr_1fr_auto]"
              }`}
            >
              <div className="app-field">
                <label htmlFor={nameId} className="app-label">
                  Name
                </label>
                <input
                  id={nameId}
                  type="text"
                  placeholder="e.g. Rina Akter"
                  maxLength={100}
                  value={name}
                  disabled={submitting}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (formNotice?.tone === "danger") setFormNotice(null);
                  }}
                  className="app-input"
                />
              </div>

              <div className="app-field">
                <label htmlFor={emailId} className="app-label">
                  Email
                </label>
                <input
                  id={emailId}
                  type="email"
                  placeholder="e.g. rina@hospital.org"
                  value={email}
                  disabled={submitting}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (formNotice?.tone === "danger") setFormNotice(null);
                  }}
                  className="app-input"
                />
              </div>

              {type === "assistant" && (
                <div className="sm:col-span-2">
                  <DoctorMultiPicker
                    doctors={approvedDoctors}
                    value={doctorIds}
                    max={MAX_DOCTORS_PER_ASSISTANT}
                    loading={doctorsLoading}
                    error={doctorsError}
                    disabled={submitting}
                    onChange={(ids) => {
                      setDoctorIds(ids);
                      if (formNotice?.tone === "danger") setFormNotice(null);
                    }}
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className={`app-action w-full sm:w-auto whitespace-nowrap ${
                  type === "assistant" ? "sm:col-span-2 sm:justify-self-end" : ""
                }`}
              >
                <HiOutlinePlus
                  className="w-4 h-4 shrink-0"
                  aria-hidden="true"
                />
                {submitting ? "Adding…" : SUBMIT_LABEL[type]}
              </button>
            </div>
          </form>

          {formNotice && (
            <p
              role={formNotice.tone === "danger" ? "alert" : "status"}
              className={`app-notice app-notice-${formNotice.tone}`}
            >
              {formNotice.text}
            </p>
          )}
        </section>

        {/* Accounts list */}
        {!isLoading && !isError && staff.length > 0 && (
          <div className="space-y-4">
            <div
              className="app-tabs max-w-full w-full sm:w-auto grid! grid-cols-2 sm:inline-flex!"
              role="tablist"
              aria-label="Account type filter"
            >
              {FILTER_TABS.map(([value, label]) => {
                const active = filter === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(value)}
                    className="app-tab inline-flex items-center justify-center gap-2 whitespace-nowrap tabular-nums"
                  >
                    {label} ({counts[value] ?? 0})
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="app-section-title">Accounts</h2>
              <p className="text-sm text-muted tabular-nums">
                {filteredStaff.length} total ·{" "}
                {filteredStaff.filter((m) => m.isActive).length} active
              </p>
            </div>
          </div>
        )}
        {isLoading ? (
          <LoadingState label="Loading staff" />
        ) : isError ? (
          <ErrorState
            title="Failed to load staff"
            description={apiErrorMessage(
              error,
              "Check your connection and try again.",
            )}
            onRetry={refetch}
          />
        ) : staff.length === 0 ? (
          <EmptyState
            title="No accounts yet."
            description="Add lab staff, an assistant or an admin using the form above."
          />
        ) : filteredStaff.length === 0 ? (
          <EmptyState title={EMPTY_FILTER_TITLE[filter]} />
        ) : (
          <>
            <div className="hidden lg:block app-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Type</th>
                    <th>Email</th>
                    <th>Added</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStaff.map((member) => {
                    const busy =
                      toggleMutation.isPending && actingId === member.id;
                    const sending = sendingId === member.id;
                    const isSelf = Boolean(me?.id && member.id === me.id);

                    return (
                      <tr key={member.id}>
                        <td>
                          <p className="font-semibold text-ink text-sm">
                            {member.name}
                            {isSelf ? " (You)" : ""}
                          </p>
                          {member.role === "assistant" && (
                            <p className="text-xs text-muted">
                              {formatAssistantDoctors(member.doctors)}
                            </p>
                          )}
                        </td>
                        <td>
                          <StatusBadge tone="neutral">
                            {TYPE_LABEL[member.role] || member.role}
                          </StatusBadge>
                        </td>
                        <td>
                          <span className="text-sm text-ink break-all">
                            {member.email}
                          </span>
                        </td>
                        <td>
                          <span className="text-sm text-muted whitespace-nowrap tabular-nums">
                            {formatAddedDate(member.createdAt)}
                          </span>
                        </td>
                        <td>
                          <StatusBadge
                            tone={member.isActive ? "success" : "danger"}
                          >
                            {member.isActive ? "Active" : "Disabled"}
                          </StatusBadge>
                        </td>
                        <td className="text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-2">
                            {member.isActive && (
                              <button
                                type="button"
                                disabled={Boolean(sendingId)}
                                onClick={() => handleResendLink(member)}
                                className="app-action app-action-secondary app-action-sm whitespace-nowrap"
                              >
                                {sending ? "Sending…" : "Send link again"}
                              </button>
                            )}
                            {!isSelf && (
                              <button
                                type="button"
                                disabled={toggleMutation.isPending}
                                onClick={() => handleToggle(member)}
                                className={`app-action app-action-sm whitespace-nowrap ${
                                  member.isActive ? "app-action-danger" : ""
                                }`}
                              >
                                {busy
                                  ? "Updating…"
                                  : member.isActive
                                    ? "Disable"
                                    : "Enable"}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="lg:hidden app-surface divide-y divide-line" role="list">
              {filteredStaff.map((member) => {
                const busy =
                  toggleMutation.isPending && actingId === member.id;
                const sending = sendingId === member.id;
                const isSelf = Boolean(me?.id && member.id === me.id);

                return (
                  <li key={member.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <p className="font-semibold text-ink text-sm break-words">
                          {member.name}
                          {isSelf ? " (You)" : ""}
                        </p>
                        {member.role === "assistant" && (
                          <p className="text-xs text-muted">
                            {formatAssistantDoctors(member.doctors)}
                          </p>
                        )}
                        <p className="text-xs text-muted break-all">
                          {member.email}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <StatusBadge
                          tone={member.isActive ? "success" : "danger"}
                        >
                          {member.isActive ? "Active" : "Disabled"}
                        </StatusBadge>
                        <StatusBadge tone="neutral">
                          {TYPE_LABEL[member.role] || member.role}
                        </StatusBadge>
                      </div>
                    </div>

                    <p className="text-xs text-muted tabular-nums">
                      Added {formatAddedDate(member.createdAt)}
                    </p>

                    <div className="pt-2 border-t border-line space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {member.isActive && (
                          <button
                            type="button"
                            disabled={Boolean(sendingId)}
                            onClick={() => handleResendLink(member)}
                            className="app-action app-action-secondary app-action-sm"
                          >
                            {sending ? "Sending…" : "Send link again"}
                          </button>
                        )}
                        {!isSelf && (
                          <button
                            type="button"
                            disabled={toggleMutation.isPending}
                            onClick={() => handleToggle(member)}
                            className={`app-action app-action-sm ${
                              member.isActive ? "app-action-danger" : ""
                            }`}
                          >
                            {busy
                              ? "Updating…"
                              : member.isActive
                                ? "Disable"
                                : "Enable"}
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </div>
  );
};

export default Staff;
