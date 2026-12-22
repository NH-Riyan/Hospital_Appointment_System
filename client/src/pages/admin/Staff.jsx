import { useContext, useEffect, useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import { HiOutlinePlus } from "react-icons/hi2";
import { AuthContext } from "../../Context/AuthContext";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
import { apiErrorMessage } from "../../utils/dhakaDate";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
  const { resetPassword } = useContext(AuthContext);

  const nameId = useId();
  const emailId = useId();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formNotice, setFormNotice] = useState(null);

  const [actingId, setActingId] = useState(null);
  const [sendingId, setSendingId] = useState(null);
  const [rowFeedback, setRowFeedback] = useState({});
  const timersRef = useRef({});

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of Object.values(timers)) {
        clearTimeout(timer);
      }
    };
  }, []);

  const setTemporaryRowFeedback = (id, feedback, durationMs = 4000) => {
    if (timersRef.current[id]) {
      clearTimeout(timersRef.current[id]);
    }
    setRowFeedback((prev) => ({ ...prev, [id]: feedback }));
    timersRef.current[id] = setTimeout(() => {
      delete timersRef.current[id];
      setRowFeedback((prev) => {
        if (!prev[id]) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }, durationMs);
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

  const toggleMutation = useMutation({
    mutationFn: async ({ id, isActive }) =>
      (await axiosSecure.patch(`/admin/staff/${id}`, { isActive })).data,
    onMutate: ({ id }) => setActingId(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["adminStaff"] });
    },
    onError: (err) => {
      Swal.fire({
        icon: "error",
        title: "Could not update staff",
        text: apiErrorMessage(err, "কিছু একটা ভুল হয়েছে। আবার চেষ্টা করুন।"),
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => setActingId(null),
  });

  const handleAddStaff = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName || !EMAIL_PATTERN.test(trimmedEmail)) {
      setFormNotice({
        tone: "danger",
        text: "নাম আর সঠিক ইমেইল দিন।",
      });
      return;
    }

    setSubmitting(true);
    setFormNotice(null);

    let created;
    try {
      created = (
        await axiosSecure.post("/admin/staff", {
          name: trimmedName,
          email: trimmedEmail,
        })
      ).data;
    } catch (err) {
      setFormNotice({
        tone: "danger",
        text: addStaffErrorMessage(err),
      });
      setSubmitting(false);
      return;
    }

    const createdName = created?.name || trimmedName;
    const createdEmail = created?.email || trimmedEmail;

    setName("");
    setEmail("");
    queryClient.invalidateQueries({ queryKey: ["adminStaff"] });

    try {
      await resetPassword(createdEmail);
      setFormNotice({
        tone: "success",
        text: `Added ${createdName}. We sent a 'set your password' email to ${createdEmail}. They sign in with that email after setting a password.`,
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
      setTemporaryRowFeedback(member.id, {
        tone: "success",
        text: "Link sent",
      });
    } catch {
      setTemporaryRowFeedback(
        member.id,
        {
          tone: "danger",
          text: "ইমেইল পাঠানো যায়নি। আবার চেষ্টা করুন।",
        },
        6000,
      );
    } finally {
      setSendingId(null);
    }
  };

  const handleToggle = async (member) => {
    if (toggleMutation.isPending) return;
    if (!member.isActive) {
      toggleMutation.mutate({ id: member.id, isActive: true });
      return;
    }

    const result = await Swal.fire({
      title: "Disable staff account?",
      text: `Disable ${member.name}? They will be signed out and cannot sign in until you enable them again.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Disable",
      cancelButtonText: "Cancel",
    });

    if (result.isConfirmed) {
      toggleMutation.mutate({ id: member.id, isActive: false });
    }
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Staff"
          description="Lab staff can submit test reports and upload reports by patient code. They cannot see doctors, users, appointments or settings."
        />

        {/* Add staff form */}
        <section className="app-surface p-5 sm:p-6 space-y-4">
          <h2 className="app-section-title">Add staff</h2>
          <form
            onSubmit={handleAddStaff}
            className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end"
            noValidate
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

            <button
              type="submit"
              disabled={submitting}
              className="app-action w-full sm:w-auto whitespace-nowrap"
            >
              <HiOutlinePlus className="w-4 h-4 shrink-0" aria-hidden="true" />
              {submitting ? "Adding…" : "Add staff"}
            </button>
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

        {/* Staff list */}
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
            title="No staff yet."
            description="Add a lab staff member using the form above."
          />
        ) : (
          <>
            <div className="hidden md:block app-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Added</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {staff.map((member) => {
                    const busy =
                      toggleMutation.isPending && actingId === member.id;
                    const sending = sendingId === member.id;
                    const feedback = rowFeedback[member.id];

                    return (
                      <tr key={member.id}>
                        <td>
                          <p className="font-semibold text-ink text-sm">
                            {member.name}
                          </p>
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
                          </div>
                          {feedback && (
                            <p
                              role={
                                feedback.tone === "danger" ? "alert" : "status"
                              }
                              className={`mt-1 text-xs font-medium ${
                                feedback.tone === "danger"
                                  ? "text-danger"
                                  : "text-[#1b5e3f]"
                              }`}
                            >
                              {feedback.text}
                            </p>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="md:hidden app-surface divide-y divide-line" role="list">
              {staff.map((member) => {
                const busy =
                  toggleMutation.isPending && actingId === member.id;
                const sending = sendingId === member.id;
                const feedback = rowFeedback[member.id];

                return (
                  <li key={member.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-ink text-sm break-words">
                          {member.name}
                        </p>
                        <p className="text-xs text-muted break-all">
                          {member.email}
                        </p>
                      </div>
                      <StatusBadge
                        tone={member.isActive ? "success" : "danger"}
                      >
                        {member.isActive ? "Active" : "Disabled"}
                      </StatusBadge>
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
                      </div>
                      {feedback && (
                        <p
                          role={feedback.tone === "danger" ? "alert" : "status"}
                          className={`text-xs font-medium ${
                            feedback.tone === "danger"
                              ? "text-danger"
                              : "text-[#1b5e3f]"
                          }`}
                        >
                          {feedback.text}
                        </p>
                      )}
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
