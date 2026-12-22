import { useState } from "react";
import Swal from "sweetalert2";
import { StatusBadge } from "../UI";
import {
  useAddAssistant,
  useDoctorAssistants,
  useRemoveAssistant,
} from "../Assistant/useAssistant";
import { apiErrorMessage } from "../../utils/dhakaDate";

const MAX_ASSISTANTS = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function assistantErrorBangla(err) {
  const code = err?.response?.data?.error?.code;
  if (code === "already_added") return "এই ইমেইল আগেই যোগ করা আছে।";
  if (code === "email_in_use")
    return "এই ইমেইলে আগে থেকেই রোগী/ডাক্তার/অ্যাডমিন অ্যাকাউন্ট আছে। অন্য ইমেইল দিন।";
  if (code === "assistant_limit") return "সর্বোচ্চ ৫ জন অ্যাসিস্ট্যান্ট যোগ করা যায়।";
  if (err?.response?.status === 400) return "সঠিক ইমেইল দিন।";
  return apiErrorMessage(err, "কিছু একটা ভুল হয়েছে। আবার চেষ্টা করুন।");
}

const DoctorAssistants = ({ id = "section-assistants" }) => {
  const [email, setEmail] = useState("");
  const [formError, setFormError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [removingIds, setRemovingIds] = useState(() => new Set());

  const {
    data: assistants = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useDoctorAssistants();
  const addMutation = useAddAssistant();
  const removeMutation = useRemoveAssistant();

  const atLimit = assistants.length >= MAX_ASSISTANTS;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (addMutation.isPending || atLimit) return;
    setSavedMsg("");
    setFormError("");

    const trimmed = email.trim().toLowerCase();
    if (!EMAIL_RE.test(trimmed)) {
      setFormError("সঠিক ইমেইল দিন।");
      return;
    }

    addMutation.mutate(trimmed, {
      onSuccess: () => {
        setEmail("");
        setFormError("");
        setSavedMsg(
          `Added. Ask them to sign up with ${trimmed} and choose Assistant.`,
        );
      },
      onError: (err) => {
        setSavedMsg("");
        setFormError(assistantErrorBangla(err));
      },
    });
  };

  const handleRemove = async (assistant) => {
    const label = assistant.name || assistant.email;
    const result = await Swal.fire({
      title: "Remove assistant?",
      text: `Remove ${label}? They will lose access right away.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Remove",
      cancelButtonText: "Keep",
    });
    if (!result.isConfirmed) return;

    setSavedMsg("");
    setFormError("");
    setRemovingIds((prev) => new Set(prev).add(assistant.id));

    removeMutation.mutate(assistant.id, {
      onError: (err) => {
        Swal.fire({
          title: "Could not remove",
          text: apiErrorMessage(err, "কিছু একটা ভুল হয়েছে। আবার চেষ্টা করুন।"),
          icon: "error",
          confirmButtonColor: "#147d78",
        });
      },
      onSettled: () => {
        setRemovingIds((prev) => {
          const next = new Set(prev);
          next.delete(assistant.id);
          return next;
        });
      },
    });
  };

  return (
    <section id={id} className="app-surface p-5 sm:p-6 space-y-5 scroll-mt-24">
      <div>
        <h2 className="app-section-title">Assistants</h2>
        <p className="text-sm text-muted mt-0.5">
          Your assistant can see your appointment list and check patients in.
          They cannot see medical records, prescriptions or your profile.
        </p>
      </div>

      {!atLimit ? (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 border-t border-line pt-4"
          noValidate
        >
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="app-field flex-1 min-w-0">
              <label htmlFor="assistant-email" className="app-label">
                Assistant email
              </label>
              <input
                id="assistant-email"
                type="email"
                className="app-input"
                placeholder="assistant@example.com"
                value={email}
                disabled={addMutation.isPending}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setFormError("");
                  setSavedMsg("");
                }}
              />
            </div>

            <button
              type="submit"
              disabled={addMutation.isPending}
              className="app-action shrink-0"
            >
              {addMutation.isPending ? "Adding…" : "Add assistant"}
            </button>
          </div>

          {formError && (
            <div role="alert" className="app-notice app-notice-danger">
              {formError}
            </div>
          )}
          {savedMsg && (
            <div role="status" className="app-notice app-notice-success">
              {savedMsg}
            </div>
          )}
        </form>
      ) : (
        <div className="border-t border-line pt-4 space-y-3">
          {savedMsg && (
            <div role="status" className="app-notice app-notice-success">
              {savedMsg}
            </div>
          )}
          <p className="app-help">
            You have reached the maximum of {MAX_ASSISTANTS} assistants. Remove
            one to add someone else.
          </p>
        </div>
      )}

      {isLoading ? (
        <p className="text-sm text-muted border-t border-line pt-4">
          Loading assistants…
        </p>
      ) : isError ? (
        <div
          role="alert"
          className="app-notice app-notice-danger flex flex-wrap items-center justify-between gap-3"
        >
          <span>
            {apiErrorMessage(error, "Could not load your assistants.")}
          </span>
          <button
            type="button"
            onClick={() => refetch()}
            className="app-action app-action-secondary app-action-sm"
          >
            Try again
          </button>
        </div>
      ) : assistants.length === 0 ? (
        <p className="text-sm text-muted border-t border-line pt-4">
          No assistants yet.
        </p>
      ) : (
        <ul className="divide-y divide-line border-t border-line" role="list">
          {assistants.map((assistant) => {
            const isRemoving = removingIds.has(assistant.id);
            return (
              <li
                key={assistant.id}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 py-3 first:pt-4 last:pb-0"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-ink break-all">
                      {assistant.name || assistant.email}
                    </p>
                    {!assistant.registered && (
                      <StatusBadge tone="warning">
                        Waiting for sign-up
                      </StatusBadge>
                    )}
                  </div>
                  {assistant.name && (
                    <p className="text-sm text-muted break-all mt-0.5">
                      {assistant.email}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleRemove(assistant)}
                  disabled={isRemoving}
                  className="inline-flex items-center justify-center min-h-[44px] px-3 rounded-[10px] text-sm font-semibold text-danger hover:bg-danger-soft disabled:opacity-55 disabled:cursor-not-allowed transition-colors shrink-0 cursor-pointer"
                >
                  {isRemoving ? "Removing…" : "Remove"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default DoctorAssistants;
