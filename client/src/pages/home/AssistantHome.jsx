import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
  HiOutlineMagnifyingGlass,
  HiOutlineXMark,
} from "react-icons/hi2";
import useMe from "../../component/Hooks/useMe";
import {
  useAssistantAction,
  useAssistantDay,
  useAssistedDoctors,
} from "../../component/Assistant/useAssistant";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
} from "../../component/UI";
import {
  addDays,
  apiErrorMessage,
  dhakaToday,
  formatDateLabel,
} from "../../utils/dhakaDate";
import { doctorDisplayName, getInitials } from "../../utils/doctorName";
import { formatTime12 } from "../../utils/time12";

const STORAGE_KEY = "assistant_selected_doctor";

function readStoredDoctorId() {
  try {
    return localStorage.getItem(STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

function storeDoctorId(id) {
  try {
    if (id) localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Ignore storage errors (e.g. private mode).
  }
}

function formatDob(dob) {
  if (typeof dob !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return "";
  const [y, m, d] = dob.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function formatGender(gender) {
  if (!gender || typeof gender !== "string") return "";
  const trimmed = gender.trim();
  if (!trimmed) return "";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}

function formatCheckedInTime(isoStr) {
  if (!isoStr) return "";
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleTimeString("en-US", {
    timeZone: "Asia/Dhaka",
    hour: "numeric",
    minute: "2-digit",
  });
}

function matchesSearch(item, rawQuery) {
  const trimmed = rawQuery.trim();
  if (!trimmed) return true;

  const qLower = trimmed.toLowerCase();
  const patient = item.patient || {};

  // 1. Name substring match (case-insensitive; supports Bangla plain includes).
  if ((patient.fullName || "").toLowerCase().includes(qLower)) {
    return true;
  }

  // 2. Patient code match (case-insensitive, e.g. "p-000007" or "000007"). Needs 4+ characters so a
  // short serial like "7" does not also match every code containing a 7.
  if (qLower.replace(/^#/, "").length >= 4 && (patient.patientCode || "").toLowerCase().includes(qLower)) {
    return true;
  }

  // 3. Serial number match (1-3 digits only, optional leading "#").
  const serialMatch = /^#?(\d{1,3})$/.exec(trimmed);
  if (serialMatch && Number(serialMatch[1]) === item.serialNo) {
    return true;
  }

  // 4. Phone digit match (3+ digits after stripping spaces, dashes, optional leading +88/88).
  const noSep = trimmed.replace(/[\s\-()]/g, "");
  const rawDigits = noSep.replace(/\D/g, "");
  const strippedDigits = noSep.replace(/^\+?88/, "").replace(/\D/g, "");
  const hasBdPrefix = /^\+?88/.test(noSep);

  const queryDigitCandidates = [];
  if (rawDigits.length >= 3) queryDigitCandidates.push(rawDigits);
  if (
    hasBdPrefix &&
    strippedDigits.length >= 3 &&
    strippedDigits !== rawDigits
  ) {
    queryDigitCandidates.push(strippedDigits);
  }

  if (queryDigitCandidates.length > 0) {
    const phones = Array.isArray(patient.phones) ? patient.phones : [];
    for (const phone of phones) {
      const phoneDigits = String(phone || "").replace(/\D/g, "");
      if (!phoneDigits) continue;
      for (const candidate of queryDigitCandidates) {
        if (phoneDigits.includes(candidate)) {
          return true;
        }
      }
    }
  }

  return false;
}

function actionErrorBangla(err) {
  const status = err?.response?.status;
  const code = err?.response?.data?.error?.code;

  if (code === "visit_in_progress") {
    return "আরেকজন রোগী এখন ডাক্তারের কাছে আছেন। আগে তার ভিজিট শেষ হোক।";
  }
  if (code === "not_today") {
    return "শুধু আজকের রোগীদের জন্য এটা করা যায়।";
  }
  if (code === "invalid_transition") {
    return "এই রোগীর জন্য এটা এখন করা যাচ্ছে না। লিস্ট রিফ্রেশ হচ্ছে।";
  }
  if (status === 404) {
    return "এই ডাক্তারের লিস্ট আর দেখা যাচ্ছে না।";
  }
  return apiErrorMessage(err, "কিছু একটা ভুল হয়েছে। আবার চেষ্টা করুন।");
}

function DoctorAvatarInline({ name, photoUrl }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [photoUrl]);

  if (photoUrl && !failed) {
    return (
      <img
        src={photoUrl}
        alt=""
        onError={() => setFailed(true)}
        className="w-11 h-11 rounded-full object-cover ring-1 ring-line bg-canvas shrink-0"
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className="w-11 h-11 rounded-full bg-brand-soft ring-1 ring-line text-brand-strong flex items-center justify-center text-sm font-bold shrink-0 select-none"
    >
      {getInitials(name, "D")}
    </span>
  );
}

function renderStatusBadge(item) {
  if (item.status === "booked") {
    return <StatusBadge tone="warning">Waiting</StatusBadge>;
  }
  if (item.status === "checked_in") {
    const timeStr = formatCheckedInTime(item.checkedInAt);
    return (
      <StatusBadge tone="success">
        {timeStr ? `Arrived ${timeStr}` : "Arrived"}
      </StatusBadge>
    );
  }
  if (item.status === "in_progress") {
    return (
      <span className="inline-flex items-center min-h-[28px] px-2.5 py-1 rounded-[8px] bg-brand text-white text-[13px] font-semibold leading-tight whitespace-nowrap">
        With the doctor
      </span>
    );
  }
  if (item.status === "completed") {
    return <StatusBadge tone="neutral">Seen</StatusBadge>;
  }
  if (item.status === "no_show") {
    return <StatusBadge tone="warning">Not here</StatusBadge>;
  }
  if (item.status === "cancelled") {
    return <StatusBadge tone="danger">Cancelled</StatusBadge>;
  }
  return <StatusBadge tone="neutral">{item.status}</StatusBadge>;
}

const AssistantHome = () => {
  const { me } = useMe();
  const queryClient = useQueryClient();
  const doctorsQuery = useAssistedDoctors();
  const actionMutation = useAssistantAction();

  const today = dhakaToday();
  const [selectedDate, setSelectedDate] = useState(today);
  const [selectedDoctorId, setSelectedDoctorId] = useState(readStoredDoctorId);
  const [query, setQuery] = useState("");
  const [actionError, setActionError] = useState("");
  const [pendingRow, setPendingRow] = useState(null); // { id, action }
  const [highlightedId, setHighlightedId] = useState(null);

  const searchInputRef = useRef(null);
  const highlightTimerRef = useRef(null);

  const doctors = useMemo(
    () => doctorsQuery.data ?? me?.assistantFor ?? [],
    [doctorsQuery.data, me?.assistantFor],
  );

  const activeDoctor = useMemo(() => {
    if (doctors.length === 0) return null;
    return doctors.find((d) => d.id === selectedDoctorId) || doctors[0];
  }, [doctors, selectedDoctorId]);

  const activeDoctorId = activeDoctor?.id || "";
  const isToday = selectedDate === today;

  useEffect(() => {
    if (activeDoctorId && activeDoctorId !== selectedDoctorId) {
      setSelectedDoctorId(activeDoctorId);
      storeDoctorId(activeDoctorId);
    }
  }, [activeDoctorId, selectedDoctorId]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const dayQuery = useAssistantDay(activeDoctorId, selectedDate);

  const items = useMemo(() => dayQuery.data?.items ?? [], [dayQuery.data]);
  const stats = dayQuery.data?.stats ?? {
    total: 0,
    waiting: 0,
    checkedIn: 0,
    completed: 0,
    skipped: 0,
    nowServing: null,
  };

  const sortedItems = useMemo(() => {
    const active = [];
    const cancelled = [];
    for (const item of items) {
      if (item.status === "cancelled") cancelled.push(item);
      else active.push(item);
    }
    return [...active, ...cancelled];
  }, [items]);

  const filteredItems = useMemo(() => {
    if (!query.trim()) return sortedItems;
    return sortedItems.filter((item) => matchesSearch(item, query));
  }, [sortedItems, query]);

  const handleSelectDoctor = (nextId) => {
    setSelectedDoctorId(nextId);
    storeDoctorId(nextId);
    setActionError("");
    setQuery("");
  };

  const handleChangeDate = (nextDate) => {
    setSelectedDate(nextDate);
    setActionError("");
  };

  const triggerHighlight = (id) => {
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    setHighlightedId(id);
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedId(null);
      highlightTimerRef.current = null;
    }, 2000);
  };

  const runAction = (item, action) => {
    if (pendingRow?.id === item.id || !isToday) return;

    const hadSearch = query.trim().length > 0;
    setActionError("");
    setPendingRow({ id: item.id, action });

    actionMutation.mutate(
      { id: item.id, action },
      {
        onSuccess: () => {
          if (action === "check-in") {
            if (hadSearch) {
              setQuery("");
              setTimeout(() => {
                searchInputRef.current?.focus();
              }, 0);
            }
            triggerHighlight(item.id);
          }
        },
        onError: (err) => {
          const code = err?.response?.data?.error?.code;
          const status = err?.response?.status;
          setActionError(actionErrorBangla(err));
          if (code === "invalid_transition") {
            dayQuery.refetch();
          }
          if (status === 404) {
            queryClient.invalidateQueries({ queryKey: ["assistantDoctors"] });
            queryClient.invalidateQueries({ queryKey: ["me"] });
          }
        },
        onSettled: () => {
          setPendingRow((prev) => (prev?.id === item.id ? null : prev));
        },
      },
    );
  };

  if (doctors.length === 0 && doctorsQuery.isLoading) {
    return (
      <div className="app-content">
        <LoadingState label="Loading your desk" />
      </div>
    );
  }

  if (doctors.length === 0 && doctorsQuery.isError) {
    return (
      <div className="app-content">
        <ErrorState
          title="Could not load your doctor list"
          description={apiErrorMessage(
            doctorsQuery.error,
            "Check your connection and try again.",
          )}
          onRetry={doctorsQuery.refetch}
        />
      </div>
    );
  }

  if (doctors.length === 0) {
    return (
      <div className="app-content">
        <EmptyState
          title="You are not assisting any doctor right now"
          description={`Ask the doctor to add your email (${me?.email || "your account email"}) in their profile.`}
        />
      </div>
    );
  }

  const hasQuery = query.trim().length > 0;
  const dayErrorIs404 = dayQuery.error?.response?.status === 404;

  return (
    <div className="app-content space-y-4 sm:space-y-5">
      {/* Header: doctor, date, live stats */}
      <section className="app-surface p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <DoctorAvatarInline
              name={activeDoctor.name}
              photoUrl={activeDoctor.photoUrl}
            />
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold text-ink truncate leading-tight">
                {doctorDisplayName(activeDoctor.name)}
              </h1>
              {activeDoctor.specialty && (
                <p className="text-sm text-muted truncate">
                  {activeDoctor.specialty}
                </p>
              )}
            </div>
          </div>

          {doctors.length > 1 && (
            <div className="sm:w-64 shrink-0">
              <label htmlFor="assistant-doctor-select" className="sr-only">
                Choose doctor
              </label>
              <select
                id="assistant-doctor-select"
                className="app-input"
                value={activeDoctorId}
                onChange={(e) => handleSelectDoctor(e.target.value)}
              >
                {doctors.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doctorDisplayName(doc.name)}
                    {doc.specialty ? ` (${doc.specialty})` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Date switcher */}
        <div className="space-y-2 border-t border-line pt-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Previous day"
                onClick={() => handleChangeDate(addDays(selectedDate, -1))}
                className="inline-flex items-center justify-center w-11 h-11 rounded-[10px] border border-line bg-white text-ink hover:bg-canvas transition-colors cursor-pointer"
              >
                <HiOutlineChevronLeft className="w-5 h-5" aria-hidden="true" />
              </button>

              <div className="px-2.5 sm:px-3 text-center min-w-[140px]">
                <span className="text-sm sm:text-[15px] font-semibold text-ink tabular-nums">
                  {isToday
                    ? `Today, ${formatDateLabel(selectedDate)}`
                    : formatDateLabel(selectedDate)}
                </span>
              </div>

              <button
                type="button"
                aria-label="Next day"
                onClick={() => handleChangeDate(addDays(selectedDate, 1))}
                className="inline-flex items-center justify-center w-11 h-11 rounded-[10px] border border-line bg-white text-ink hover:bg-canvas transition-colors cursor-pointer"
              >
                <HiOutlineChevronRight className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {!isToday && (
              <button
                type="button"
                onClick={() => handleChangeDate(today)}
                className="app-action app-action-secondary app-action-sm"
              >
                Today
              </button>
            )}
          </div>

          {!isToday && (
            <p className="text-xs text-muted">
              Viewing another day (read-only). Actions are available for today
              only.
            </p>
          )}
        </div>

        {/* Slim stats bar */}
        <div
          className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3 text-sm tabular-nums"
          aria-label="Queue summary"
        >
          <span className="font-semibold text-ink">
            {stats.nowServing != null
              ? `Now with the doctor: #${stats.nowServing}`
              : "Nobody with the doctor"}
          </span>
          <span className="text-muted">
            Waiting <strong className="text-ink">{stats.waiting}</strong>
          </span>
          <span className="text-muted">
            Arrived <strong className="text-ink">{stats.checkedIn}</strong>
          </span>
          <span className="text-muted">
            Seen <strong className="text-ink">{stats.completed}</strong>
          </span>
          <span className="text-muted">
            Not here <strong className="text-ink">{stats.skipped}</strong>
          </span>
        </div>
      </section>

      {/* Dismissible action error banner */}
      {actionError && (
        <div
          role="alert"
          className="app-notice app-notice-danger flex items-start justify-between gap-3"
        >
          <span className="text-sm font-medium">{actionError}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setActionError("")}
            className="inline-flex items-center justify-center w-8 h-8 -my-1 -mr-1 rounded-[8px] text-danger hover:bg-white/60 transition-colors shrink-0 cursor-pointer"
          >
            <HiOutlineXMark className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Search box */}
      <section className="app-surface p-4 sm:p-5 space-y-2">
        <label
          htmlFor="assistant-patient-search"
          className="app-label text-[15px] font-semibold"
        >
          Find a patient
        </label>
        <div className="relative">
          <HiOutlineMagnifyingGlass
            className="w-5 h-5 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            id="assistant-patient-search"
            type="search"
            autoFocus={isToday}
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name, phone or serial"
            className="app-input min-h-[52px] pl-11 pr-12 text-base"
          />
          {hasQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery("");
                searchInputRef.current?.focus();
              }}
              className="inline-flex items-center justify-center w-10 h-10 rounded-[8px] text-muted hover:text-ink hover:bg-canvas absolute right-1.5 top-1/2 -translate-y-1/2 transition-colors cursor-pointer"
            >
              <HiOutlineXMark className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
        </div>
        {hasQuery && (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <p className="text-xs font-medium text-muted tabular-nums">
              {filteredItems.length}{" "}
              {filteredItems.length === 1 ? "match" : "matches"}
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                searchInputRef.current?.focus();
              }}
              className="text-xs font-semibold text-brand hover:underline min-h-[32px] px-2 cursor-pointer"
            >
              Clear
            </button>
          </div>
        )}
      </section>

      {/* Appointment list */}
      {dayQuery.isLoading ? (
        <LoadingState label="Loading appointments" />
      ) : dayQuery.isError ? (
        <ErrorState
          title="Could not load appointments"
          description={
            dayErrorIs404
              ? "এই ডাক্তারের লিস্ট আর দেখা যাচ্ছে না।"
              : apiErrorMessage(
                  dayQuery.error,
                  "Check your connection and try again.",
                )
          }
          onRetry={dayQuery.refetch}
        />
      ) : sortedItems.length === 0 ? (
        <EmptyState title="No appointments for this day." />
      ) : filteredItems.length === 0 ? (
        <div className="app-surface p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-ink">No matching patients</p>
          <p className="text-sm text-muted">
            Check the spelling, phone digits, or serial number.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              searchInputRef.current?.focus();
            }}
            className="app-action app-action-secondary app-action-sm"
          >
            Clear search
          </button>
        </div>
      ) : (
        <ul
          className="app-surface divide-y divide-line overflow-hidden"
          role="list"
        >
          {filteredItems.map((item) => {
            const patient = item.patient || {};
            const isCancelled = item.status === "cancelled";
            const isCompleted = item.status === "completed";
            const isInProgress = item.status === "in_progress";
            const isWaiting =
              item.status === "booked" || item.status === "checked_in";
            const isRowPending = pendingRow?.id === item.id;
            const isHighlighted = highlightedId === item.id;
            const pendingAction = isRowPending ? pendingRow.action : "";

            const dobText = formatDob(patient.dob);
            const genderText = formatGender(patient.gender);
            const identityParts = [
              patient.age != null ? `${patient.age} y` : "",
              genderText,
              dobText ? `born ${dobText}` : "",
            ].filter(Boolean);

            const phones = [
              ...new Set(
                (Array.isArray(patient.phones) ? patient.phones : []).filter(
                  Boolean,
                ),
              ),
            ];
            const estTime =
              isWaiting && item.estimatedTime
                ? formatTime12(item.estimatedTime)
                : "";

            const showActions = isToday && !isCancelled && !isCompleted;

            return (
              <li
                key={item.id}
                className={`p-3.5 sm:p-4 motion-safe:transition-colors motion-safe:duration-300 ${
                  isHighlighted
                    ? "bg-brand-soft"
                    : isInProgress
                      ? "bg-brand-soft/40"
                      : ""
                } ${isCancelled ? "opacity-60" : ""}`}
              >
                <div className="flex items-start gap-3 sm:gap-4">
                  {/* Dominant serial */}
                  <div
                    className={`w-[54px] sm:w-[62px] shrink-0 pt-0.5 font-display text-2xl sm:text-[28px] font-bold leading-none tabular-nums ${
                      isCancelled
                        ? "text-muted line-through"
                        : isInProgress
                          ? "text-brand"
                          : "text-ink"
                    }`}
                  >
                    #{item.serialNo}
                  </div>

                  {/* Details + actions */}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-base font-semibold text-ink leading-snug break-words">
                        {patient.fullName || "Patient"}
                      </span>
                      {renderStatusBadge(item)}
                      {item.type === "report_review" && (
                        <StatusBadge tone="neutral">Report review</StatusBadge>
                      )}
                    </div>

                    {identityParts.length > 0 && (
                      <p className="text-[13px] text-muted leading-snug">
                        {identityParts.join(" · ")}
                      </p>
                    )}

                    {(phones.length > 0 || patient.patientCode || estTime) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-muted tabular-nums">
                        {phones.length > 0 && (
                          <span className="font-medium text-ink/90">
                            {phones.join(" / ")}
                          </span>
                        )}
                        {patient.patientCode && (
                          <span className="font-mono text-xs text-muted">
                            {patient.patientCode}
                          </span>
                        )}
                        {estTime && <span>Est. {estTime}</span>}
                      </div>
                    )}

                    {showActions && (
                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        {item.status === "booked" && (
                          <>
                            <button
                              type="button"
                              disabled={isRowPending}
                              onClick={() => runAction(item, "check-in")}
                              className="app-action min-h-[42px] px-4 py-2 text-sm"
                            >
                              {pendingAction === "check-in"
                                ? "Checking in…"
                                : "Check in"}
                            </button>
                            <button
                              type="button"
                              disabled={isRowPending}
                              onClick={() => runAction(item, "start")}
                              className="app-action app-action-secondary min-h-[42px] px-4 py-2 text-sm"
                            >
                              {pendingAction === "start"
                                ? "Calling…"
                                : "Call in"}
                            </button>
                            <button
                              type="button"
                              disabled={isRowPending}
                              onClick={() => runAction(item, "skip")}
                              className="inline-flex items-center justify-center min-h-[42px] px-3 rounded-[10px] text-sm font-medium text-muted hover:text-ink hover:bg-canvas disabled:opacity-55 disabled:cursor-not-allowed transition-colors cursor-pointer"
                            >
                              {pendingAction === "skip"
                                ? "Saving…"
                                : "Not here"}
                            </button>
                          </>
                        )}

                        {item.status === "checked_in" && (
                          <>
                            <button
                              type="button"
                              disabled={isRowPending}
                              onClick={() => runAction(item, "start")}
                              className="app-action min-h-[42px] px-4 py-2 text-sm"
                            >
                              {pendingAction === "start"
                                ? "Calling…"
                                : "Call in"}
                            </button>
                            <button
                              type="button"
                              disabled={isRowPending}
                              onClick={() => runAction(item, "undo-check-in")}
                              className="inline-flex items-center justify-center min-h-[42px] px-3 rounded-[10px] text-sm font-medium text-muted hover:text-ink hover:bg-canvas disabled:opacity-55 disabled:cursor-not-allowed transition-colors cursor-pointer"
                            >
                              {pendingAction === "undo-check-in"
                                ? "Undoing…"
                                : "Undo check-in"}
                            </button>
                            <button
                              type="button"
                              disabled={isRowPending}
                              onClick={() => runAction(item, "skip")}
                              className="inline-flex items-center justify-center min-h-[42px] px-3 rounded-[10px] text-sm font-medium text-muted hover:text-ink hover:bg-canvas disabled:opacity-55 disabled:cursor-not-allowed transition-colors cursor-pointer"
                            >
                              {pendingAction === "skip"
                                ? "Saving…"
                                : "Not here"}
                            </button>
                          </>
                        )}

                        {item.status === "in_progress" && (
                          <>
                            <button
                              type="button"
                              disabled={isRowPending}
                              onClick={() => runAction(item, "return")}
                              className="app-action app-action-secondary min-h-[42px] px-4 py-2 text-sm"
                            >
                              {pendingAction === "return"
                                ? "Returning…"
                                : "Back to waiting"}
                            </button>
                            <button
                              type="button"
                              disabled={isRowPending}
                              onClick={() => runAction(item, "skip")}
                              className="inline-flex items-center justify-center min-h-[42px] px-3 rounded-[10px] text-sm font-medium text-muted hover:text-ink hover:bg-canvas disabled:opacity-55 disabled:cursor-not-allowed transition-colors cursor-pointer"
                            >
                              {pendingAction === "skip"
                                ? "Saving…"
                                : "Not here"}
                            </button>
                          </>
                        )}

                        {item.status === "no_show" && (
                          <button
                            type="button"
                            disabled={isRowPending}
                            onClick={() => runAction(item, "check-in")}
                            className="app-action min-h-[42px] px-4 py-2 text-sm"
                          >
                            {pendingAction === "check-in"
                              ? "Checking in…"
                              : "Check in"}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default AssistantHome;
