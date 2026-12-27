import { useContext, useState } from "react";
import { AuthContext } from "../../Context/AuthContext";
import Swal from "../../utils/swal";
import { StatusBadge } from "../UI";
import {
  useAddAssistant,
  useDoctorAssistants,
  useRemoveAssistant,
} from "../Assistant/useAssistant";
import { apiErrorMessage } from "../../utils/dhakaDate";
import {
  isValidPhone,
  normalizePhone,
  PHONE_ERROR,
  PHONE_MAX_LENGTH,
} from "../../utils/phone";

const MAX_ASSISTANTS = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function assistantErrorMessage(err) {
  const code = err?.response?.data?.error?.code;
  if (code === "already_added") return "This email is already added.";
  if (code === "email_in_use")
    return "This email is already used by a patient, doctor, or admin account. Use a different email.";
  if (code === "assistant_limit")
    return "You can add at most 5 assistants.";
  if (code === "assistant_doctor_limit")
    return "This person already assists 3 doctors, the most one assistant can. Ask them to use another email.";
  if (err?.response?.status === 400)
    return apiErrorMessage(err, "Please check the assistant details and try again.");
  return apiErrorMessage(err, "Something went wrong. Please try again.");
}

const DoctorAssistants = ({ id = "section-assistants" }) => {
  const { resetPassword } = useContext(AuthContext);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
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

    const trimmedName = name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setFormError("Enter the assistant's name (2–100 characters).");
      return;
    }

    const normalizedPhone = normalizePhone(phone);
    if (!isValidPhone(normalizedPhone)) {
      setFormError(PHONE_ERROR);
      return;
    }

    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(trimmedEmail)) {
      setFormError("Enter a valid email address.");
      return;
    }

    addMutation.mutate(
      { email: trimmedEmail, name: trimmedName, phone: normalizedPhone },
      {
        onSuccess: async (data) => {
          setName("");
          setPhone("");
          setEmail("");
          setFormError("");
          if (!data?.accountCreated) {
            setSavedMsg(`Added. ${trimmedEmail} already has an assistant account and can sign in now.`);
            return;
          }
          // A new account was made: send the "set your password" email, as the admin page does.
          try {
            await resetPassword(trimmedEmail);
            setSavedMsg(
              `Added. We emailed ${trimmedEmail} a link to set a password. Then they sign in with that email and password.`,
            );
          } catch {
            setSavedMsg(
              `Added, but the password email could not be sent. Ask them to use "Forgot password" on the sign-in page with ${trimmedEmail}.`,
            );
          }
        },
        onError: (err) => {
          setSavedMsg("");
          setFormError(assistantErrorMessage(err));
        },
      },
    );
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="app-field min-w-0">
              <label htmlFor="assistant-name" className="app-label">
                Name
              </label>
              <input
                id="assistant-name"
                type="text"
                required
                minLength={2}
                maxLength={100}
                className="app-input"
                placeholder="Assistant full name"
                value={name}
                disabled={addMutation.isPending}
                onChange={(e) => {
                  setName(e.target.value);
                  setFormError("");
                  setSavedMsg("");
                }}
              />
            </div>

            <div className="app-field min-w-0">
              <label htmlFor="assistant-phone" className="app-label">
                Phone
              </label>
              <input
                id="assistant-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                maxLength={PHONE_MAX_LENGTH}
                aria-invalid={formError === PHONE_ERROR ? "true" : undefined}
                aria-describedby={formError === PHONE_ERROR ? "assistant-phone-error" : undefined}
                required
                className="app-input tabular-nums"
                placeholder="01712345678"
                value={phone}
                disabled={addMutation.isPending}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setFormError("");
                  setSavedMsg("");
                }}
              />
            </div>

            <div className="app-field min-w-0">
              <label htmlFor="assistant-email" className="app-label">
                Email
              </label>
              <input
                id="assistant-email"
                type="email"
                required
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
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={addMutation.isPending}
              className="app-action shrink-0"
            >
              {addMutation.isPending ? "Adding…" : "Add assistant"}
            </button>
          </div>

          {formError && (
            <div
              id={formError === PHONE_ERROR ? "assistant-phone-error" : undefined}
              role="alert"
              className="app-notice app-notice-danger"
            >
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
                    <p className="text-sm font-semibold text-ink break-words">
                      {assistant.name || "Name not given"}
                    </p>
                    {!assistant.registered && (
                      <StatusBadge tone="warning">
                        No account yet
                      </StatusBadge>
                    )}
                  </div>
                  <p className="text-sm text-muted tabular-nums mt-0.5">
                    {assistant.phone || "—"}
                  </p>
                  <p className="text-sm text-muted break-all mt-0.5">
                    {assistant.email}
                  </p>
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
