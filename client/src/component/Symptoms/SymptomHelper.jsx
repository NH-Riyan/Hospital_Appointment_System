import { useContext, useId, useState } from "react";
import { Link } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { AuthContext } from "../../Context/AuthContext";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { apiErrorMessage } from "../../utils/dhakaDate";
import { StatusBadge } from "../UI";
import useT from "../../i18n/useT";

const MIN_CHARS = 3;
const MAX_CHARS = 500;
const RATE_LIMIT_MESSAGE = "অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।";
const FALLBACK_ERROR_MESSAGE = "এখন সাজেশন দেওয়া যাচ্ছে না। নিজে বিভাগ বেছে নিন বা আবার চেষ্টা করুন।";

const getSymptomError = (err) => {
  const status = err?.response?.status;
  const code = err?.response?.data?.error?.code;
  if (status === 429 || code === "rate_limited") {
    return RATE_LIMIT_MESSAGE;
  }
  if (status === 400 && code === "validation_error") {
    return apiErrorMessage(err, FALLBACK_ERROR_MESSAGE);
  }
  return FALLBACK_ERROR_MESSAGE;
};

const SymptomHelper = ({ onPickDepartment }) => {
  const { t } = useT();
  const { user, loading: authLoading } = useContext(AuthContext);
  const axiosSecure = useAxiosSecure();

  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");

  const panelId = useId();
  const textareaId = useId();
  const countId = useId();

  const mutation = useMutation({
    mutationFn: async (symptomText) => {
      const { data } = await axiosSecure.post("/symptom-check", { text: symptomText });
      return data;
    },
  });

  const trimmed = text.trim();
  const canSubmit = trimmed.length >= MIN_CHARS && !mutation.isPending;
  const result = mutation.data || null;
  const departments = Array.isArray(result?.departments) ? result.departments : [];

  const submitSymptoms = () => {
    if (!canSubmit) return;
    mutation.mutate(trimmed);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submitSymptoms();
  };

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      submitSymptoms();
    }
  };

  const handlePick = (dept) => {
    if (!dept || dept.doctorCount === 0) return;
    onPickDepartment({ id: dept.id, name: dept.name });
    setOpen(false);
  };

  return (
    <div className="mt-2 w-full">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}
        className="min-h-[44px] inline-flex items-center rounded-[6px] bg-transparent border-0 px-1 text-left text-sm font-medium text-white/90 hover:text-white hover:underline underline-offset-4 cursor-pointer"
      >
        {t("Not sure which department? Describe your symptoms")}
      </button>

      {open && (
        <div
          id={panelId}
          className="mt-2 w-full rounded-[14px] border border-line bg-white p-4 sm:p-5 text-ink"
        >
          {authLoading ? (
            <p className="text-sm text-muted">{t("Checking your account…")}</p>
          ) : !user ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-ink">
                {t("Sign in to describe your symptoms and get a department suggestion.")}
              </p>
              <Link to="/auth/login" className="app-action app-action-sm shrink-0">
                {t("Sign in")}
              </Link>
            </div>
          ) : (
            <>
              <form onSubmit={handleSubmit} className="space-y-3">
                <div className="app-field">
                  <div className="flex items-baseline justify-between gap-2">
                    <label htmlFor={textareaId} className="app-label">
                      {t("What are you feeling?")}
                    </label>
                    <span id={countId} className="app-help tabular-nums shrink-0">
                      {text.length}/{MAX_CHARS}
                    </span>
                  </div>
                  <textarea
                    id={textareaId}
                    rows={3}
                    maxLength={MAX_CHARS}
                    aria-describedby={countId}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={t("e.g. fever and cough for 3 days, or মাথা ব্যথা আর চোখে ঝাপসা দেখা")}
                    className="app-input"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={!canSubmit}
                    className="app-action app-action-sm"
                  >
                    {mutation.isPending ? t("Checking…") : t("Suggest a department")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="app-action app-action-secondary app-action-sm"
                  >
                    {t("Close")}
                  </button>
                </div>
              </form>

              <p className="app-help mt-3 leading-relaxed">
                {t("This only suggests a department. It is not a diagnosis. In an emergency, go to the nearest hospital emergency or call 999.")}
              </p>

              <div aria-live="polite">
                {mutation.isError && (
                  <div className="app-notice app-notice-danger mt-4" role="alert">
                    {getSymptomError(mutation.error)}
                  </div>
                )}

                {result && (
                  <div className="mt-4 space-y-3 border-t border-line pt-4">
                    {result.emergency ? (
                      <>
                        <div className="app-notice app-notice-danger space-y-1" role="alert">
                          <p className="font-bold">{t("This may be an emergency")}</p>
                          <p>
                            {t("Go to the nearest hospital emergency now, or call 999. Do not wait for an appointment.")}
                          </p>
                        </div>
                        {departments.length > 0 && (
                          <p className="text-sm font-medium text-muted">
                            {t("Afterwards, you can see:")}
                          </p>
                        )}
                      </>
                    ) : !result.matched ? (
                      <p className="text-sm text-muted">
                        {t("We couldn't tell from that. General medicine is a good place to start.")}
                      </p>
                    ) : (
                      departments.length > 0 && (
                        <p className="text-sm font-medium text-muted">
                          {t("Suggested departments")}
                        </p>
                      )
                    )}

                    {departments.length > 0 && (
                      <ul className="space-y-2">
                        {departments.map((dept, index) => {
                          const doctorCount = Number(dept.doctorCount) || 0;
                          const isDisabled = doctorCount === 0;
                          const showBestMatch = index === 0 && result.matched;

                          return (
                            <li key={dept.id}>
                              <button
                                type="button"
                                disabled={isDisabled}
                                onClick={() => handlePick(dept)}
                                className={`w-full min-h-[44px] flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3.5 py-2.5 text-left transition-colors ${
                                  isDisabled
                                    ? "border-line bg-canvas text-muted opacity-70 cursor-not-allowed"
                                    : "border-line bg-white text-ink hover:border-brand hover:bg-brand-soft/60 cursor-pointer"
                                }`}
                              >
                                <span className="flex flex-wrap items-center gap-2 min-w-0">
                                  <span className="text-sm font-semibold break-words">
                                    {dept.name}
                                  </span>
                                  {showBestMatch && (
                                    <StatusBadge tone="neutral">{t("Best match")}</StatusBadge>
                                  )}
                                </span>
                                <span className="text-xs sm:text-sm text-muted tabular-nums shrink-0">
                                  {isDisabled
                                    ? t("No doctors yet")
                                    : doctorCount === 1
                                      ? t("{n} doctor", { n: doctorCount })
                                      : t("{n} doctors", { n: doctorCount })}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default SymptomHelper;
